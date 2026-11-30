package com.researchgraph.llm;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** researchgraph.llm.*; provider is "ollama" or "gemini". */
@Validated
@ConfigurationProperties("researchgraph.llm")
public record LlmProperties(
        @NotBlank String provider,
        @NotNull Duration timeout,
        @Valid @NotNull Ollama ollama,
        @Valid @NotNull Gemini gemini) {

    public record Ollama(@NotBlank String baseUrl, @NotBlank String chatModel, @NotBlank String embedModel,
                         @Min(512) int numCtx) {
    }

    /** apiKey may be empty when Ollama is used. */
    public record Gemini(@NotBlank String baseUrl, String apiKey, @NotBlank String chatModel,
                         @NotBlank String embedModel) {
    }
}
