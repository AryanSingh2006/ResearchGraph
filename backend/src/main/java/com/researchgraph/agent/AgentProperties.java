package com.researchgraph.agent;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Agent engine settings (researchgraph.agents.*). The "demo" profile lowers the thresholds so retire and
 * spawn happen within a few clicks.
 */
@Validated
@ConfigurationProperties("researchgraph.agents")
public record AgentProperties(
        /* retire or merge when a task-type score drops below this */
        @DecimalMin("0") @DecimalMax("1") double retireBelow,
        /* ...but only after this many rated actions of that task type */
        @Min(1) int minRatedActions,
        /* spawn a specialist once a task type was requested this many times in a workspace */
        @Min(1) int spawnAfter,
        /* chance of picking a random capable agent instead of the best, so weaker agents still get rated */
        @DecimalMin("0") @DecimalMax("1") double exploreRate,
        /* pause before each job so the live feed is easy to follow in a demo */
        @NotNull Duration simulatedDelay,
        /* run jobs on the calling thread instead of a virtual thread (tests) */
        boolean runInline) {
}
