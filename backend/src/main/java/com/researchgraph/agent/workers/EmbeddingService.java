package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentTx;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.llm.LlmClient;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Makes sure nodes have an embedding from the current model, and returns all vectors by node id.
 * Used by the Librarian and the embedding Linker. A vector from another model is replaced, not mixed in.
 */
@Service
@RequiredArgsConstructor
public class EmbeddingService {

    static final int BATCH = 16;
    static final int CONTENT_CHARS = 2000;

    private final LlmClient llm;
    private final NodeRepository nodeRepository;
    private final AgentTx tx;

    public Map<UUID, float[]> ensureEmbeddings(List<Node> nodes) {
        String model = llm.embeddingModel();
        Map<UUID, float[]> vectors = new HashMap<>();
        List<Node> missing = new ArrayList<>();
        for (Node node : nodes) {
            if (node.getEmbedding() != null && model.equals(node.getEmbeddingModel())) {
                vectors.put(node.getId(), node.getEmbedding());
            } else {
                missing.add(node);
            }
        }
        for (int start = 0; start < missing.size(); start += BATCH) {
            List<Node> batch = missing.subList(start, Math.min(missing.size(), start + BATCH));
            List<float[]> embedded = llm.embed(batch.stream().map(node -> text(node, model)).toList());
            Map<UUID, float[]> found = new HashMap<>();
            for (int i = 0; i < batch.size(); i++) {
                found.put(batch.get(i).getId(), embedded.get(i));
            }
            // store only the vector, re-reading each node so edits made meanwhile are not overwritten
            tx.run(() -> found.forEach((id, vector) -> nodeRepository.findById(id).ifPresent(node -> {
                node.setEmbedding(vector);
                node.setEmbeddingModel(model);
                nodeRepository.save(node);
            })));
            vectors.putAll(found);
        }
        return vectors;
    }

    /** What gets embedded: title, summary and the start of the text. nomic models expect a task prefix. */
    static String text(Node node, String model) {
        StringBuilder text = new StringBuilder();
        if (model.contains("nomic")) {
            text.append("search_document: ");
        }
        text.append(node.getTitle());
        if (node.getSummary() != null) {
            text.append("\n").append(node.getSummary());
        }
        if (node.getContent() != null) {
            String content = node.getContent();
            text.append("\n").append(content, 0, Math.min(content.length(), CONTENT_CHARS));
        }
        return text.toString();
    }
}
