package com.researchgraph.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.stream.IntStream;
import com.researchgraph.ratelimit.AiQuota;
import com.researchgraph.ratelimit.RateLimitProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GeminiClientTest {

    private MockRestServiceServer server;
    private GeminiClient client;

    @BeforeEach
    void setUp() {
        client = client("secret-key");
    }

    @Test
    void generateSendsTheKeyAsHeaderAndTurnsOffThinking() {
        server.expect(requestTo("https://gemini/v1beta/models/gemini-2.5-flash:generateContent"))
                .andExpect(header("x-goog-api-key", "secret-key"))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value("be brief"))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value("hello"))
                .andExpect(jsonPath("$.generationConfig.maxOutputTokens").value(40))
                .andExpect(jsonPath("$.generationConfig.thinkingConfig.thinkingBudget").value(0))
                .andRespond(withSuccess("""
                        {"candidates": [{"content": {"parts": [{"text": "Hi "}, {"text": "there"}]}}]}
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.generate("be brief", "hello", 40)).isEqualTo("Hi there");
        server.verify();
    }

    @Test
    void newerModelsGetAThinkingLevelInsteadOfABudget() {
        GeminiClient newer = client("secret-key", "gemini-3.5-flash-lite");
        server.expect(requestTo("https://gemini/v1beta/models/gemini-3.5-flash-lite:generateContent"))
                .andExpect(jsonPath("$.generationConfig.thinkingConfig.thinkingLevel").value("minimal"))
                .andExpect(jsonPath("$.generationConfig.thinkingConfig.thinkingBudget").doesNotExist())
                .andRespond(withSuccess("{\"candidates\": [{\"content\": {\"parts\": [{\"text\": \"ok\"}]}}]}",
                        MediaType.APPLICATION_JSON));

        assertThat(newer.generate("s", "p", 10)).isEqualTo("ok");
        server.verify();
    }

    @Test
    void blockedAnswerIsUnavailable() {
        server.expect(requestTo("https://gemini/v1beta/models/gemini-2.5-flash:generateContent"))
                .andRespond(withSuccess("{\"promptFeedback\": {\"blockReason\": \"SAFETY\"}}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> client.generate("s", "p", 10))
                .isInstanceOf(LlmUnavailableException.class)
                .hasMessageContaining("SAFETY");
    }

    @Test
    void embeddingsGoInBatchesOfAHundredWith768Numbers() {
        server.expect(ExpectedCount.once(), requestTo("https://gemini/v1beta/models/gemini-embedding-001:batchEmbedContents"))
                .andExpect(jsonPath("$.requests.length()").value(100))
                .andExpect(jsonPath("$.requests[0].outputDimensionality").value(768))
                .andExpect(jsonPath("$.requests[0].model").value("models/gemini-embedding-001"))
                .andRespond(withSuccess(embeddings(100), MediaType.APPLICATION_JSON));
        server.expect(ExpectedCount.once(), requestTo("https://gemini/v1beta/models/gemini-embedding-001:batchEmbedContents"))
                .andExpect(jsonPath("$.requests.length()").value(1))
                .andRespond(withSuccess(embeddings(1), MediaType.APPLICATION_JSON));

        List<float[]> vectors = client.embed(IntStream.range(0, 101).mapToObj(i -> "text " + i).toList());
        assertThat(vectors).hasSize(101);
        server.verify();
    }

    @Test
    void badKeyOrQuotaIsUnavailableAndTheKeyIsNotInTheMessage() {
        server.expect(requestTo("https://gemini/v1beta/models/gemini-2.5-flash:generateContent"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        assertThatThrownBy(() -> client.generate("s", "p", 10))
                .isInstanceOf(LlmUnavailableException.class)
                .message().doesNotContain("secret-key");
    }

    @Test
    void withoutAKeyNothingIsSent() {
        GeminiClient noKey = client("");

        assertThat(noKey.status().reachable()).isFalse();
        assertThat(noKey.status().hint()).contains("GEMINI_API_KEY");
        assertThatThrownBy(() -> noKey.generate("s", "p", 10)).isInstanceOf(LlmUnavailableException.class);
        server.verify();
    }

    private GeminiClient client(String key) {
        return client(key, "gemini-2.5-flash");
    }

    private GeminiClient client(String key, String chatModel) {
        LlmProperties props = new LlmProperties("gemini", Duration.ofSeconds(5),
                new LlmProperties.Ollama("http://ollama", "qwen2.5:1.5b", "nomic-embed-text", 4096),
                new LlmProperties.Gemini("https://gemini", key, chatModel, "gemini-embedding-001"));
        RestClient.Builder builder = RestClient.builder().baseUrl("https://gemini");
        server = MockRestServiceServer.bindTo(builder).build();
        return new GeminiClient(props, builder.build(), new AiQuota(new RateLimitProperties(1, 1, 1, 100, 100)));
    }

    private static String embeddings(int count) {
        String one = "{\"values\": [" + String.join(",", Collections.nCopies(768, "0.01")) + "]}";
        return "{\"embeddings\": [" + String.join(",", Collections.nCopies(count, one)) + "]}";
    }
}
