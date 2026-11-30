package com.researchgraph.llm;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.http.HttpClient;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Local models through the Ollama HTTP API (default provider). */
@Component
@ConditionalOnProperty(prefix = "researchgraph.llm", name = "provider", havingValue = "ollama", matchIfMissing = true)
public class OllamaClient implements LlmClient {

    private final LlmProperties.Ollama settings;
    private final RestClient http;

    @Autowired
    public OllamaClient(LlmProperties properties, RestClient.Builder builder) {
        this(properties, builder
                .baseUrl(properties.ollama().baseUrl())
                .requestFactory(timeouts(properties))
                .build());
    }

    OllamaClient(LlmProperties properties, RestClient http) {
        this.settings = properties.ollama();
        this.http = http;
    }

    @Override
    public String generate(String system, String prompt, int maxTokens) {
        JsonNode answer = call("/api/generate", Map.of(
                "model", settings.chatModel(),
                "system", system,
                "prompt", prompt,
                "stream", false,
                "options", Map.of("temperature", 0.2, "num_ctx", settings.numCtx(), "num_predict", maxTokens)));
        return answer.path("response").asText("").strip();
    }

    @Override
    public List<float[]> embed(List<String> texts) {
        if (texts.isEmpty()) {
            return List.of();
        }
        JsonNode answer = call("/api/embed", Map.of("model", settings.embedModel(), "input", texts, "truncate", true));
        List<float[]> vectors = new ArrayList<>();
        for (JsonNode embedding : answer.path("embeddings")) {
            vectors.add(Vectors.toVector(embedding, settings.embedModel()));
        }
        if (vectors.size() != texts.size()) {
            throw new LlmUnavailableException("Ollama returned " + vectors.size() + " embeddings for " + texts.size() + " texts");
        }
        return vectors;
    }

    @Override
    public String embeddingModel() {
        return "ollama/" + settings.embedModel();
    }

    @Override
    public LlmStatus status() {
        List<String> needed = List.of(settings.chatModel(), settings.embedModel());
        try {
            JsonNode tags = http.get().uri("/api/tags").retrieve().body(JsonNode.class);
            List<String> installed = new ArrayList<>();
            if (tags != null) {
                tags.path("models").forEach(model -> installed.add(model.path("name").asText()));
            }
            List<String> missing = needed.stream()
                    .filter(model -> !installed.contains(model) && !installed.contains(model + ":latest"))
                    .toList();
            String hint = missing.isEmpty() ? null : "Run: " + String.join(" ; ",
                    missing.stream().map(model -> "docker compose exec ollama ollama pull " + model).toList());
            return new LlmStatus("ollama", settings.chatModel(), settings.embedModel(), true, missing, hint);
        } catch (RestClientException e) {
            return new LlmStatus("ollama", settings.chatModel(), settings.embedModel(), false, needed,
                    "Ollama is not reachable at " + settings.baseUrl() + ". Start it: docker compose up -d ollama");
        }
    }

    private JsonNode call(String path, Map<String, Object> body) {
        try {
            JsonNode answer = http.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body)
                    .retrieve().body(JsonNode.class);
            if (answer == null) {
                throw new LlmUnavailableException("Ollama sent an empty answer for " + path);
            }
            return answer;
        } catch (RestClientException e) {
            throw new LlmUnavailableException("Ollama call " + path + " failed: " + e.getMessage(), e);
        }
    }

    static JdkClientHttpRequestFactory timeouts(LlmProperties properties) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(5)).build());
        factory.setReadTimeout(properties.timeout());
        return factory;
    }
}
