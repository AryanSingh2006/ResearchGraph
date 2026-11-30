package com.researchgraph.llm;

import com.fasterxml.jackson.databind.JsonNode;

/** Small vector helpers shared by the LLM clients and the agents. */
public final class Vectors {

    private Vectors() {
    }

    static float[] toVector(JsonNode values, String model) {
        if (values.size() != LlmClient.DIMENSIONS) {
            throw new LlmUnavailableException("Embedding model " + model + " returned " + values.size()
                    + " numbers, but " + LlmClient.DIMENSIONS + " are needed");
        }
        float[] vector = new float[values.size()];
        for (int i = 0; i < vector.length; i++) {
            vector[i] = (float) values.get(i).asDouble();
        }
        return vector;
    }

    /** Cosine similarity that does not assume the vectors are normalised (Gemini's 768-dim vectors are not). */
    public static double cosine(float[] a, float[] b) {
        double dot = 0;
        double normA = 0;
        double normB = 0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }
        return normA == 0 || normB == 0 ? 0 : dot / Math.sqrt(normA * normB);
    }
}
