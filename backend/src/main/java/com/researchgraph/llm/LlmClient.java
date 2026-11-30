package com.researchgraph.llm;

import java.util.List;

/**
 * The one door to a language model. Ollama (local) or Gemini (cloud) sits behind it, chosen by LLM_PROVIDER.
 * Every failure to reach the model is an {@link LlmUnavailableException}.
 */
public interface LlmClient {

    /** Every embedding has this many numbers, to fit the nodes.embedding vector(768) column. */
    int DIMENSIONS = 768;

    /** Text answer for a prompt; the system text sets the rules, maxTokens caps the length of the answer. */
    String generate(String system, String prompt, int maxTokens);

    /** One vector per text, same order. */
    List<float[]> embed(List<String> texts);

    /** Name of the embedding model, stored next to each vector. */
    String embeddingModel();

    /** Is the model reachable and are the needed models there? Never throws. */
    LlmStatus status();

    record LlmStatus(String provider, String chatModel, String embedModel, boolean reachable,
                     List<String> missingModels, String hint) {
    }
}
