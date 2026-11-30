package com.researchgraph.fetch;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** researchgraph.fetch.*; allowPrivateHosts must stay false outside tests. */
@Validated
@ConfigurationProperties("researchgraph.fetch")
public record FetchProperties(boolean allowPrivateHosts, @NotNull Duration timeout, @Min(1024) long maxBytes) {
}
