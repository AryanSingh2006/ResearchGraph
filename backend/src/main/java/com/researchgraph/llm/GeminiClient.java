package com.researchgraph.llm;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.ratelimit.AiQuota;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Google Gemini over its REST API, used with LLM_PROVIDER=gemini. The key goes in a header, never in the URL. */
@Component
@ConditionalOnProperty(prefix = "researchgraph.llm", name = "provider", havingValue = "gemini")
public class GeminiClient implements LlmClient {

    // the batch embedding call accepts at most 100 texts
    static final int EMBED_BATCH = 100;

    private final LlmProperties.Gemini settings;
    private final RestClient http;
    private final AiQuota quota;

    @Autowired
    public GeminiClient(LlmProperties properties, RestClient.Builder builder, AiQuota quota) {
        this(properties, builder
                .baseUrl(properties.gemini().baseUrl())
                .requestFactory(OllamaClient.timeouts(properties))
                .build(), quota);
    }

    GeminiClient(LlmProperties properties, RestClient http, AiQuota quota) {
        this.settings = properties.gemini();
        this.http = http;
        this.quota = quota;
    }

    @Override
    public String generate(String system, String prompt, int maxTokens) {
        Map<String, Object> config = new HashMap<>(Map.of("temperature", 0.2, "maxOutputTokens", maxTokens));
        if (settings.chatModel().contains("flash")) {
            // flash models "think" first, which would eat the token budget of short answers
            config.put("thinkingConfig", leastThinking(settings.chatModel()));
        }
        JsonNode answer = call(settings.chatModel() + ":generateContent", Map.of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text", system))),
                "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", prompt)))),
                "generationConfig", config));
        JsonNode parts = answer.path("candidates").path(0).path("content").path("parts");
        if (parts.isMissingNode() || parts.isEmpty()) {
            String reason = answer.path("promptFeedback").path("blockReason").asText("no candidates");
            throw new LlmUnavailableException("Gemini gave no answer (" + reason + ")");
        }
        StringBuilder text = new StringBuilder();
        parts.forEach(part -> text.append(part.path("text").asText("")));
        return text.toString().strip();
    }

    /** 2.5 models take a token budget; later ones take a level and reject a budget of zero. */
    private static Map<String, Object> leastThinking(String model) {
        if (model.startsWith("gemini-2.5")) {
            return Map.of("thinkingBudget", 0);
        }
        return Map.of("thinkingLevel", model.contains("flash-lite") ? "minimal" : "low");
    }

    @Override
    public List<float[]> embed(List<String> texts) {
        List<float[]> vectors = new ArrayList<>();
        for (int start = 0; start < texts.size(); start += EMBED_BATCH) {
            List<Map<String, Object>> requests = texts.subList(start, Math.min(texts.size(), start + EMBED_BATCH))
                    .stream()
                    .map(text -> Map.<String, Object>of(
                            "model", "models/" + settings.embedModel(),
                            "content", Map.of("parts", List.of(Map.of("text", text))),
                            "outputDimensionality", DIMENSIONS))
                    .toList();
            JsonNode answer = call(settings.embedModel() + ":batchEmbedContents", Map.of("requests", requests));
            answer.path("embeddings").forEach(embedding ->
                    vectors.add(Vectors.toVector(embedding.path("values"), settings.embedModel())));
        }
        if (vectors.size() != texts.size()) {
            throw new LlmUnavailableException("Gemini returned " + vectors.size() + " embeddings for " + texts.size() + " texts");
        }
        return vectors;
    }

    @Override
    public String embeddingModel() {
        return "gemini/" + settings.embedModel();
    }

    /** No network call: only checks that a key is configured. */
    @Override
    public LlmStatus status() {
        boolean hasKey = settings.apiKey() != null && !settings.apiKey().isBlank();
        return new LlmStatus("gemini", settings.chatModel(), settings.embedModel(), hasKey, List.of(),
                hasKey ? null : "Set GEMINI_API_KEY in .env");
    }

    private JsonNode call(String modelAndMethod, Map<String, Object> body) {
        if (settings.apiKey() == null || settings.apiKey().isBlank()) {
            throw new LlmUnavailableException("GEMINI_API_KEY is not set");
        }
        quota.acquire();
        try {
            JsonNode answer = http.post().uri("/v1beta/models/" + modelAndMethod)
                    .header("x-goog-api-key", settings.apiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(JsonNode.class);
            if (answer == null) {
                throw new LlmUnavailableException("Gemini sent an empty answer");
            }
            return answer;
        } catch (RestClientException e) {
            // the message never contains the key: it is sent as a header
            throw new LlmUnavailableException("Gemini call failed: " + e.getMessage(), e);
        }
    }
}
