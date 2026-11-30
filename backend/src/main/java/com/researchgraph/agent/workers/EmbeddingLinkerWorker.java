package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.llm.Prompts;
import com.researchgraph.llm.Vectors;
import com.researchgraph.timeline.MapEventService;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiFunction;
import org.springframework.stereotype.Component;

/**
 * Linker strategy "embedding": links nodes whose meaning is close (cosine similarity of their embeddings from the
 * language model), and asks the LLM for a one-sentence reason per link. The keyword Linker is the LLM-free rival.
 */
@Component
public class EmbeddingLinkerWorker extends LinkerWorker {

    static final int TEXT_FOR_REASON = 600;

    private final EmbeddingService embeddings;
    private final LlmClient llm;
    private final WorkerProperties properties;

    public EmbeddingLinkerWorker(NodeRepository nodes, EdgeRepository edges, MapEventService events, AgentTx tx,
                                 EmbeddingService embeddings, LlmClient llm, WorkerProperties properties) {
        super(nodes, edges, events, tx);
        this.embeddings = embeddings;
        this.llm = llm;
        this.properties = properties;
    }

    @Override
    public String strategy() {
        return "embedding";
    }

    @Override
    protected BiFunction<NodeText, NodeText, Optional<Suggestion>> comparer(List<Node> nodes) {
        Map<UUID, float[]> vectors = embeddings.ensureEmbeddings(nodes);
        return (a, b) -> {
            double similarity = Vectors.cosine(vectors.get(a.id()), vectors.get(b.id()));
            if (similarity < properties.linkSimilarity()) {
                return Optional.empty();
            }
            return Optional.of(new Suggestion(a.id(), b.id(), "RELATED", similarity,
                    String.format("Similar meaning (similarity %.2f)", similarity)));
        };
    }

    @Override
    protected List<Suggestion> explain(List<Suggestion> suggestions, Map<UUID, Node> nodes) {
        if (!properties.llmLinkReasons()) {
            return suggestions;
        }
        List<Suggestion> explained = new ArrayList<>();
        for (Suggestion suggestion : suggestions) {
            Node a = nodes.get(suggestion.sourceId());
            Node b = nodes.get(suggestion.targetId());
            String reason = suggestion.reason();
            try {
                String sentence = TextMaths.cleanSentence(llm.generate(Prompts.LINK_SYSTEM,
                        Prompts.linkReason(a.getTitle(), snippet(a), b.getTitle(), snippet(b)), 80), 400);
                if (!sentence.isBlank()) {
                    reason = sentence + String.format(" (similarity %.2f)", suggestion.score());
                }
            } catch (LlmUnavailableException e) {
                // the link is still good without a nice sentence; keep the plain reason
            }
            explained.add(new Suggestion(suggestion.sourceId(), suggestion.targetId(), suggestion.type(),
                    suggestion.score(), reason));
        }
        return explained;
    }

    private static String snippet(Node node) {
        String text = node.getSummary() != null ? node.getSummary() : nullToEmpty(node.getContent());
        return text.length() > TEXT_FOR_REASON ? text.substring(0, TEXT_FOR_REASON) : text;
    }
}
