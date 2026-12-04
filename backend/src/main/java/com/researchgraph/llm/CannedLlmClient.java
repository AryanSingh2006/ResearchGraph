package com.researchgraph.llm;

import com.researchgraph.agent.workers.TextFeatures;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * LLM_PROVIDER=canned: no model at all. Answers are fixed sentences per prompt type and embeddings are hashed word
 * vectors (texts that share words come out similar). Fast and predictable, for the end-to-end test and for showing
 * the app on a machine without Ollama. Pair it with low similarity cut-offs, the real ones are tuned for
 * nomic-embed-text.
 */
@Component
@ConditionalOnProperty(prefix = "researchgraph.llm", name = "provider", havingValue = "canned")
public class CannedLlmClient implements LlmClient {

    static final String LINK_REASON = "Both sources discuss the same method.";
    static final String CRITIC_ANSWER = "The obtained numbers are close to the reported ones, "
            + "so the result looks reproduced on this small setup.";

    @Override
    public String generate(String system, String prompt, int maxTokens) {
        if (system.equals(Prompts.TOPIC_SYSTEM)) {
            String first = prompt.lines().filter(line -> line.startsWith("- ")).findFirst().orElse("- Sources");
            List<String> words = TextFeatures.tokens(first);
            return words.isEmpty() ? "Related sources" : capitalise(words.get(0)) + " studies";
        }
        if (system.equals(Prompts.LINK_SYSTEM)) {
            return LINK_REASON;
        }
        if (system.equals(Prompts.PLANNER_SYSTEM) || system.equals(Prompts.DEBUGGER_SYSTEM)) {
            return "{}";
        }
        if (system.equals(Prompts.CRITIC_SYSTEM)) {
            return CRITIC_ANSWER;
        }
        if (prompt.contains("Combine them")) {
            return "A short summary put together from the notes.";
        }
        if (prompt.matches("(?s)^Text \\d+ of \\d+ from .*")) {
            return "Notes on one part of the text.";
        }
        String title = prompt.lines().filter(line -> line.startsWith("Title: ")).findFirst()
                .map(line -> line.substring("Title: ".length())).orElse("this source");
        return "Short summary of " + title + ".";
    }

    @Override
    public List<float[]> embed(List<String> texts) {
        return texts.stream().map(CannedLlmClient::vector).toList();
    }

    @Override
    public String embeddingModel() {
        return "canned/hashed-words";
    }

    @Override
    public LlmStatus status() {
        return new LlmStatus("canned", "canned", "canned/hashed-words", true, List.of(),
                "Fixed answers, no language model. Set LLM_PROVIDER=ollama or gemini for real summaries.");
    }

    /** Hashing trick: each keyword adds to one of the slots, then the vector is scaled to length 1. */
    static float[] vector(String text) {
        float[] vector = new float[DIMENSIONS];
        Map<String, Long> counts = TextFeatures.tokens(text).stream()
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        counts.forEach((token, count) -> {
            int hash = token.hashCode();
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

    private static String capitalise(String word) {
        return Character.toUpperCase(word.charAt(0)) + word.substring(1);
    }
}
