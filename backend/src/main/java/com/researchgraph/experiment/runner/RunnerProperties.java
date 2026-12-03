package com.researchgraph.experiment.runner;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** researchgraph.runner.*: where the Python runner is and the limits every run gets. */
@Validated
@ConfigurationProperties("researchgraph.runner")
public record RunnerProperties(
        String url,
        /* connect timeout and timeout for the short calls (health, packages, check) */
        Duration requestTimeout,
        /* wall-clock limit per run; the runner kills the script after this */
        @Min(5) @Max(600) int runTimeoutSeconds,
        @Min(128) @Max(4096) int memoryMb,
        /* how much of the log is stored on the run; the live feed gets every line */
        @Min(1000) int maxLogChars) {
}
