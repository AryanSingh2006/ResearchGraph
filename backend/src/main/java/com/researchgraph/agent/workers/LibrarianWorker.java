package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.graph.Topic;
import com.researchgraph.graph.TopicRepository;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.llm.Prompts;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Librarian: embeds nodes, groups similar ones (average-linkage clustering on cosine similarity) and turns each
 * group of 2+ into a topic named by the LLM. Nodes you already put in a topic are left alone unless the task says
 * "reassign": true. A topic with the same name is reused instead of duplicated.
 */
@Component
@RequiredArgsConstructor
public class LibrarianWorker implements AgentWorker {

    static final int MAX_NODES = 300;
    static final int TITLES_FOR_NAME = 8;
    static final List<String> PALETTE = List.of(
            "#5B8DC9", "#6BA368", "#D4A24C", "#8C6BB8", "#C9737D", "#4FA3A5", "#A0785A", "#7A8B99");

    private final NodeRepository nodeRepository;
    private final TopicRepository topicRepository;
    private final EmbeddingService embeddings;
    private final LlmClient llm;
    private final MapEventService events;
    private final AgentTx tx;
    private final WorkerProperties properties;

    @Override
    public AgentRole role() {
        return AgentRole.LIBRARIAN;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        UUID workspaceId = action.getWorkspaceId();
        boolean reassign = Payloads.flag(action, "reassign");
        Set<UUID> scope = new HashSet<>(Payloads.nodeIds(action));
        List<Node> nodes = nodeRepository.findByWorkspaceId(workspaceId).stream()
                .filter(node -> scope.isEmpty() || scope.contains(node.getId()))
                .filter(node -> reassign || node.getTopicId() == null)
                .sorted(Comparator.comparing(Node::getCreatedAt).reversed())
                .limit(MAX_NODES)
                .toList();
        if (nodes.size() < 2) {
            return WorkResult.failedNoReward(payload("reason", "Fewer than two nodes without a topic to group"));
        }

        Map<UUID, float[]> vectors = embeddings.ensureEmbeddings(nodes);
        List<List<Integer>> groups = TextMaths.averageLinkage(
                nodes.stream().map(node -> vectors.get(node.getId())).toList(), properties.clusterSimilarity());

        List<Group> named = new ArrayList<>();
        for (List<Integer> group : groups) {
            List<Node> members = group.stream().map(nodes::get).toList();
            named.add(new Group(name(members), members.stream().map(Node::getId).toList()));
        }
        List<Map<String, Object>> topics = tx.write(() -> save(workspaceId, agent.getId(), named, reassign));
        int grouped = named.stream().mapToInt(group -> group.nodeIds().size()).sum();
        // finding no groups is a valid answer; the Librarian is rated only when it made topics
        Map<String, Object> result = payload("topics", topics, "nodesGrouped", grouped,
                "nodesLeftAlone", nodes.size() - grouped);
        return topics.isEmpty() ? WorkResult.okRewardLater(result) : WorkResult.ok(result);
    }

    private record Group(String name, List<UUID> nodeIds) {
    }

    private String name(List<Node> members) {
        List<String> titles = members.stream().map(Node::getTitle).limit(TITLES_FOR_NAME).toList();
        String name = TextMaths.cleanName(llm.generate(Prompts.TOPIC_SYSTEM, Prompts.topicName(titles), 20), 60);
        return name.isBlank() ? TextMaths.keywordName(titles) : name;
    }

    private List<Map<String, Object>> save(UUID workspaceId, UUID agentId, List<Group> groups, boolean reassign) {
        List<Topic> existing = new ArrayList<>(topicRepository.findByWorkspaceId(workspaceId));
        List<Map<String, Object>> saved = new ArrayList<>();
        for (Group group : groups) {
            Topic topic = existing.stream()
                    .filter(t -> t.getName().toLowerCase(Locale.ROOT).equals(group.name().toLowerCase(Locale.ROOT)))
                    .findFirst()
                    .orElse(null);
            boolean created = topic == null;
            if (created) {
                topic = new Topic();
                topic.setWorkspaceId(workspaceId);
                topic.setName(group.name());
                topic.setColor(PALETTE.get(existing.size() % PALETTE.size()));
                topicRepository.saveAndFlush(topic);
                existing.add(topic);
                events.recordByAgent(workspaceId, MapEventType.TOPIC_CREATED, topic.getId(),
                        payload("name", topic.getName(), "color", topic.getColor(), "source", "agent"), agentId);
            }
            List<UUID> moved = new ArrayList<>();
            for (UUID nodeId : group.nodeIds()) {
                Node fresh = nodeRepository.findById(nodeId).orElse(null);
                // the user may have put it in a topic meanwhile
                if (fresh == null || (!reassign && fresh.getTopicId() != null)) {
                    continue;
                }
                fresh.setTopicId(topic.getId());
                nodeRepository.save(fresh);
                events.recordByAgent(workspaceId, MapEventType.NODE_UPDATED, nodeId,
                        payload("topicId", topic.getId(), "source", "agent"), agentId);
                moved.add(nodeId);
            }
            saved.add(payload("topicId", topic.getId(), "name", topic.getName(), "newTopic", created,
                    "nodeIds", moved));
        }
        return saved;
    }
}
