package com.researchgraph.agent.workers;

import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Stand-in text embeddings: every keyword is hashed into one of 768 slots (the "hashing trick"), weighted by
 * how often it appears, then the vector is normalised so cosine similarity is a dot product.
 * shortcut: no synonyms or meaning, only shared words; phase 6 replaces vector() with Ollama nomic-embed-text.
 */
public final class EmbeddingSimilarity {

    static final int DIMENSIONS = 768;
    static final double MIN_SIMILARITY = 0.3;

    private EmbeddingSimilarity() {
    }

    public static float[] vector(String text) {
        float[] vector = new float[DIMENSIONS];
        Map<String, Long> counts = TextFeatures.tokens(text).stream()
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        counts.forEach((token, count) -> {
            int hash = token.hashCode();
            // a second bit of the hash picks the sign, so collisions tend to cancel out instead of adding up
            float sign = ((hash >>> 16) & 1) == 0 ? 1f : -1f;
            vector[Math.floorMod(hash, DIMENSIONS)] += sign * (float) (1 + Math.log(count));
        });
        double norm = 0;
        for (float value : vector) {
            norm += value * value;
        }
        if (norm > 0) {
            float scale = (float) (1 / Math.sqrt(norm));
            for (int i = 0; i < vector.length; i++) {
                vector[i] *= scale;
            }
        }
        return vector;
    }

    public static double cosine(float[] a, float[] b) {
        double dot = 0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
        }
        return dot;
    }

    /** Builds the vectors once, then compares pairs by cosine similarity. */
    public static BiFunction<NodeText, NodeText, Optional<Suggestion>> comparer(List<NodeText> nodes) {
        Map<UUID, float[]> vectors = new HashMap<>();
        nodes.forEach(node -> vectors.put(node.id(), vector(node.all())));
        return (a, b) -> {
            double similarity = cosine(vectors.get(a.id()), vectors.get(b.id()));
            if (similarity < MIN_SIMILARITY) {
                return Optional.empty();
            }
            Set<String> shared = new HashSet<>(TextFeatures.tokens(a.all()));
            shared.retainAll(new HashSet<>(TextFeatures.tokens(b.all())));
            String reason = String.format("Similar wording (similarity %.2f), shared words: %s",
                    similarity, LinkCandidates.preview(List.copyOf(shared)));
            return Optional.of(new Suggestion(a.id(), b.id(), "RELATED", similarity, reason));
        };
    }
}
