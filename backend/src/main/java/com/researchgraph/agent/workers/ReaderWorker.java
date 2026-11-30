package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Reader, phase 5 version: an extractive summary (the first sentences of the node's text).
 * shortcut: no understanding of the text; phase 6 fetches the page or PDF and summarises with the LLM.
 * It never overwrites a summary someone already wrote.
 */
@Component
@RequiredArgsConstructor
public class ReaderWorker implements AgentWorker {

    static final int SENTENCES = 3;
    static final int MAX_CHARS = 600;

    private final NodeRepository nodeRepository;
    private final MapEventService events;

    @Override
    public AgentRole role() {
        return AgentRole.READER;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        List<UUID> summarised = new ArrayList<>();
        List<Map<String, Object>> skipped = new ArrayList<>();
        for (UUID nodeId : Payloads.nodeIds(action)) {
            Node node = nodeRepository.findByIdAndWorkspaceId(nodeId, action.getWorkspaceId()).orElse(null);
            if (node == null) {
                skipped.add(payload("nodeId", nodeId, "reason", "The node no longer exists"));
            } else if (node.getSummary() != null) {
                skipped.add(payload("nodeId", nodeId, "reason", "It already has a summary"));
            } else if (node.getContent() == null) {
                skipped.add(payload("nodeId", nodeId, "reason", "There is no text to summarise yet"));
            } else {
                String summary = firstSentences(node.getContent());
                node.setSummary(summary);
                // the summary is part of the text the embedding describes
                node.setEmbedding(null);
                nodeRepository.save(node);
                events.recordByAgent(action.getWorkspaceId(), MapEventType.NODE_UPDATED, nodeId,
                        payload("summary", summary, "source", "agent"), agent.getId());
                summarised.add(nodeId);
            }
        }
        nodeRepository.flush();
        Map<String, Object> result = payload("summarised", summarised, "skipped", skipped);
        return summarised.isEmpty() ? WorkResult.failed(result) : WorkResult.ok(result);
    }

    static String firstSentences(String text) {
        String clean = text.strip().replaceAll("\\s+", " ");
        String summary = Arrays.stream(clean.split("(?<=[.!?])\\s+"))
                .limit(SENTENCES)
                .collect(Collectors.joining(" "));
        return summary.length() <= MAX_CHARS ? summary : summary.substring(0, MAX_CHARS - 3).strip() + "...";
    }
}
