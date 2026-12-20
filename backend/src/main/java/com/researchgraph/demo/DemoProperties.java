package com.researchgraph.demo;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** researchgraph.demo.*: the one-click demo account. */
@ConfigurationProperties("researchgraph.demo")
public record DemoProperties(
        @DefaultValue("true") boolean enabled,
        /** How long a demo account lives before the cleanup job removes it. */
        @DefaultValue("24h") Duration ttl,
        @DefaultValue("1h") Duration cleanupEvery,
        /** Model calls one demo account may make in its lifetime (Gemini only; a local model is not counted). */
        @DefaultValue("25") int aiPerAccount,
        /** Model calls all demo accounts together may make per day, so demos cannot use up the shared allowance. */
        @DefaultValue("80") int aiPerDay) {

    public static DemoProperties defaults() {
        return new DemoProperties(true, Duration.ofHours(24), Duration.ofHours(1), 25, 80);
    }
}
