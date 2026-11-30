package com.researchgraph.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.io.IOException;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OllamaClientTest {

    static final LlmProperties PROPS = new LlmProperties("ollama", Duration.ofSeconds(5),
            new LlmProperties.Ollama("http://ollama", "qwen2.5:1.5b", "nomic-embed-text", 4096),
            new LlmProperties.Gemini("https://gemini", "", "gemini-2.5-flash", "gemini-embedding-001"));

    private MockRestServiceServer server;
    private OllamaClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://ollama");
        server = MockRestServiceServer.bindTo(builder).build();
        client = new OllamaClient(PROPS, builder.build());
    }

    @Test
    void generateSendsModelPromptAndLimits() {
        server.expect(requestTo("http://ollama/api/generate"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.model").value("qwen2.5:1.5b"))
                .andExpect(jsonPath("$.system").value("be brief"))
                .andExpect(jsonPath("$.prompt").value("hello"))
                .andExpect(jsonPath("$.stream").value(false))
                .andExpect(jsonPath("$.options.num_ctx").value(4096))
                .andExpect(jsonPath("$.options.num_predict").value(50))
                .andRespond(withSuccess("{\"response\": \"  Hi there \\n\", \"done\": true}", MediaType.APPLICATION_JSON));

        assertThat(client.generate("be brief", "hello", 50)).isEqualTo("Hi there");
        server.verify();
    }

    @Test
    void embedSendsOneBatchAndChecksTheSize() {
        server.expect(requestTo("http://ollama/api/embed"))
                .andExpect(jsonPath("$.model").value("nomic-embed-text"))
                .andExpect(jsonPath("$.input.length()").value(2))
                .andRespond(withSuccess("{\"embeddings\": [" + vector(768, 0.1) + "," + vector(768, 0.2) + "]}",
                        MediaType.APPLICATION_JSON));

        List<float[]> vectors = client.embed(List.of("a", "b"));
        assertThat(vectors).hasSize(2);
        assertThat(vectors.get(1)).hasSize(768);
        assertThat(vectors.get(1)[0]).isEqualTo(0.2f);
        assertThat(client.embeddingModel()).isEqualTo("ollama/nomic-embed-text");
    }

    @Test
    void wrongVectorSizeIsRefused() {
        server.expect(requestTo("http://ollama/api/embed"))
                .andRespond(withSuccess("{\"embeddings\": [" + vector(384, 0.1) + "]}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> client.embed(List.of("a")))
                .isInstanceOf(LlmUnavailableException.class)
                .hasMessageContaining("384").hasMessageContaining("768");
    }

    @Test
    void serverErrorsAndConnectionProblemsMeanUnavailable() {
        server.expect(requestTo("http://ollama/api/generate")).andRespond(withServerError());
        assertThatThrownBy(() -> client.generate("s", "p", 10)).isInstanceOf(LlmUnavailableException.class);

        server.reset();
        server.expect(requestTo("http://ollama/api/generate")).andRespond(withException(new IOException("refused")));
        assertThatThrownBy(() -> client.generate("s", "p", 10)).isInstanceOf(LlmUnavailableException.class);
    }

    @Test
    void statusListsMissingModelsWithThePullCommand() {
        server.expect(requestTo("http://ollama/api/tags"))
                .andRespond(withSuccess("{\"models\": [{\"name\": \"qwen2.5:1.5b\"}]}", MediaType.APPLICATION_JSON));

        LlmClient.LlmStatus status = client.status();
        assertThat(status.reachable()).isTrue();
        assertThat(status.missingModels()).containsExactly("nomic-embed-text");
        assertThat(status.hint()).contains("ollama pull nomic-embed-text");
    }

    @Test
    void statusWhenOllamaIsDown() {
        server.expect(requestTo("http://ollama/api/tags")).andRespond(withException(new IOException("refused")));

        LlmClient.LlmStatus status = client.status();
        assertThat(status.reachable()).isFalse();
        assertThat(status.hint()).contains("docker compose up -d ollama");
    }

    static String vector(int size, double value) {
        return "[" + String.join(",", Collections.nCopies(size, String.valueOf(value))) + "]";
    }
}
