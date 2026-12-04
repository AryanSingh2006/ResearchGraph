package com.researchgraph.llm;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class CannedLlmClientTest {

    private final CannedLlmClient client = new CannedLlmClient();

    @Test
    void answersEachKindOfPromptWithAFixedSensibleText() {
        assertThat(client.generate(Prompts.SUMMARY_SYSTEM, "Title: Dropout\nAbstract:\nSome text", 300))
                .isEqualTo("Short summary of Dropout.");
        assertThat(client.generate(Prompts.TOPIC_SYSTEM, "Sources:\n- Dropout: a way to prevent overfitting\n", 20))
                .isEqualTo("Dropout studies");
        assertThat(client.generate(Prompts.LINK_SYSTEM, "A and B", 60)).isEqualTo(CannedLlmClient.LINK_REASON);
        assertThat(client.generate(Prompts.PLANNER_SYSTEM, "plan", 200)).isEqualTo("{}");
        assertThat(client.generate(Prompts.DEBUGGER_SYSTEM, "fix", 200)).isEqualTo("{}");
        assertThat(client.generate(Prompts.CRITIC_SYSTEM, "numbers", 200)).isEqualTo(CannedLlmClient.CRITIC_ANSWER);
        assertThat(client.status().reachable()).isTrue();
    }

    @Test
    void textsThatShareWordsGetSimilarVectors() {
        List<float[]> vectors = client.embed(List.of("dropout prevents overfitting in neural networks",
                "dropout reduces overfitting of neural networks", "baking bread at home"));

        assertThat(vectors.get(0)).hasSize(LlmClient.DIMENSIONS);
        assertThat(Vectors.cosine(vectors.get(0), vectors.get(1))).isGreaterThan(0.5);
        assertThat(Vectors.cosine(vectors.get(0), vectors.get(2))).isLessThan(0.2);
    }
}
