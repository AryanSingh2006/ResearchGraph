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
        @DefaultValue("1h") Duration cleanupEvery) {
}
