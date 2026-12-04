package com.researchgraph.support;

import com.researchgraph.agent.workers.EmbeddingSimilarity;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.llm.Prompts;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Stand-in language model for tests: fast and deterministic. Embeddings are hashed word vectors (similar words give
 * similar vectors), answers are fixed sentences per prompt type, every prompt is recorded, and it can be switched
 * off to test what happens when the model is down.
 */
public class FakeLlmClient implements LlmClient {

    public static final String LINK_REASON = "Both are about dropout.";
    public static final String CRITIC_ANSWER = "The gap is probably due to fewer training epochs.";

    /** What the Planner and Debugger get back; "{}" means "no change". */
    public volatile String plannerAnswer = "{}";
    public volatile String debuggerAnswer = "{}";

    public final List<String> prompts = new CopyOnWriteArrayList<>();
    public volatile boolean unavailable;

    @Override
    public String generate(String system, String prompt, int maxTokens) {
        failIfOff();
        prompts.add(prompt);
        if (system.equals(Prompts.TOPIC_SYSTEM)) {
            // a typical small-model answer with clutter the cleaner must remove
            String firstItem = prompt.lines().filter(line -> line.startsWith("- ")).findFirst().orElse("- Group");
            return "\"Topic: " + firstItem.substring(2).split(" ")[0] + " studies.\"";
        }
        if (system.equals(Prompts.LINK_SYSTEM)) {
            return LINK_REASON;
        }
        if (system.equals(Prompts.PLANNER_SYSTEM)) {
            return plannerAnswer;
        }
        if (system.equals(Prompts.DEBUGGER_SYSTEM)) {
            return debuggerAnswer;
        }
        if (system.equals(Prompts.CRITIC_SYSTEM)) {
            return CRITIC_ANSWER;
        }
        if (prompt.contains("Combine them")) {
            return "Combined summary of the notes.";
        }
        if (prompt.matches("(?s)^Text \\d+ of \\d+ from .*")) {
            return "Notes on one part.";
        }
        String title = prompt.lines().filter(line -> line.startsWith("Title: ")).findFirst().orElse("Title: ?");
        return "Summary of " + title.substring("Title: ".length()) + ".";
    }

    @Override
    public List<float[]> embed(List<String> texts) {
        failIfOff();
        return texts.stream().map(EmbeddingSimilarity::vector).toList();
    }

    @Override
    public String embeddingModel() {
        return "fake/hashed";
    }

    @Override
    public LlmStatus status() {
        return new LlmStatus("fake", "fake-chat", "fake-embed", !unavailable, List.of(), null);
    }

    public void reset() {
        unavailable = false;
        prompts.clear();
        plannerAnswer = "{}";
        debuggerAnswer = "{}";
    }

    private void failIfOff() {
        if (unavailable) {
            throw new LlmUnavailableException("The fake model is switched off");
        }
    }
}
