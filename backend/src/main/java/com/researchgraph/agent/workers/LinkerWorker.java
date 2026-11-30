package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import com.researchgraph.graph.Edge;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.EdgeStatus;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;

/**
 * Base for both Linkers: loads the nodes, asks the strategy to compare pairs, optionally lets the strategy improve
 * the reasons, then writes the best pairs as SUGGESTED links in one short transaction. The reward comes later,
 * from the user accepting or rejecting each link.
 */
@RequiredArgsConstructor
public abstract class LinkerWorker implements AgentWorker {

    static final int MAX_SUGGESTIONS = 5;
    // shortcut: pairs grow with n^2, so only the newest 300 nodes are compared; use the pgvector index past that
    static final int MAX_NODES = 300;

    private final NodeRepository nodeRepository;
    private final EdgeRepository edgeRepository;
    private final MapEventService events;
    private final AgentTx tx;

    /** How this strategy scores a pair; may prepare data (e.g. embeddings) for the given nodes first. */
    protected abstract BiFunction<NodeText, NodeText, Optional<Suggestion>> comparer(List<Node> nodes);

    /** Chance to rewrite the reasons of the chosen suggestions (the embedding Linker asks the LLM). */
    protected List<Suggestion> explain(List<Suggestion> suggestions, Map<UUID, Node> nodes) {
        return suggestions;
    }

    @Override
    public AgentRole role() {
        return AgentRole.LINKER;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        UUID workspaceId = action.getWorkspaceId();
        List<Node> nodes = nodeRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Node::getCreatedAt).reversed())
                .limit(MAX_NODES)
                .toList();
        List<NodeText> texts = nodes.stream()
                .map(node -> new NodeText(node.getId(), node.getTitle(), node.getUrl(),
                        String.join(" ", nullToEmpty(node.getSummary()), nullToEmpty(node.getContent()))))
                .toList();

        List<Suggestion> picked = LinkCandidates.choose(texts, new HashSet<>(Payloads.nodeIds(action)),
                existingPairs(workspaceId), comparer(nodes), MAX_SUGGESTIONS);
        picked = explain(picked, nodes.stream().collect(Collectors.toMap(Node::getId, Function.identity())));

        List<Suggestion> chosen = picked;
        List<Map<String, Object>> written = tx.write(() -> save(workspaceId, agent.getId(), chosen));
        return WorkResult.okRewardLater(payload("strategy", strategy(), "nodesCompared", nodes.size(),
                "suggested", written));
    }

    private List<Map<String, Object>> save(UUID workspaceId, UUID agentId, List<Suggestion> suggestions) {
        // checked again inside the write: someone may have linked the pair while the model was thinking
        Set<String> existing = existingPairs(workspaceId);
        List<Map<String, Object>> written = new ArrayList<>();
        for (Suggestion suggestion : suggestions) {
            if (!existing.add(LinkCandidates.pairKey(suggestion.sourceId(), suggestion.targetId()))) {
                continue;
            }
            Edge edge = new Edge();
            edge.setWorkspaceId(workspaceId);
            edge.setSourceId(suggestion.sourceId());
            edge.setTargetId(suggestion.targetId());
            edge.setType(suggestion.type());
            edge.setReason(suggestion.reason());
            edge.setStatus(EdgeStatus.SUGGESTED);
            edge.setCreatedByAgent(agentId);
            edgeRepository.save(edge);
            events.recordByAgent(workspaceId, MapEventType.EDGE_CREATED, edge.getId(), payload(
                    "sourceId", edge.getSourceId(), "targetId", edge.getTargetId(), "type", edge.getType(),
                    "status", EdgeStatus.SUGGESTED, "reason", edge.getReason()), agentId);
            written.add(payload("edgeId", edge.getId(), "sourceId", edge.getSourceId(),
                    "targetId", edge.getTargetId(), "score", Math.round(suggestion.score() * 100) / 100.0,
                    "reason", suggestion.reason()));
        }
        edgeRepository.flush();
        return written;
    }

    private Set<String> existingPairs(UUID workspaceId) {
        return edgeRepository.findByWorkspaceId(workspaceId).stream()
                .map(edge -> LinkCandidates.pairKey(edge.getSourceId(), edge.getTargetId()))
                .collect(Collectors.toCollection(HashSet::new));
    }

    static String nullToEmpty(String text) {
        return text == null ? "" : text;
    }
}
