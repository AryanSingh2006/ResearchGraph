package com.researchgraph.ratelimit;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** researchgraph.rate-limit.*; the auth limits are per client address, the AI limits are for the whole app. */
@Validated
@ConfigurationProperties("researchgraph.rate-limit")
public record RateLimitProperties(
        @Min(1) int loginPerMinute,
        @Min(1) int registerPerHour,
        @Min(1) int demoPerHour,
        @Min(1) int aiPerMinute,
        @Min(1) int aiPerDay) {
}
