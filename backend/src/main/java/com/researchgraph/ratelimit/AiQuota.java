package com.researchgraph.ratelimit;

import com.researchgraph.llm.LlmUnavailableException;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** Caps calls to the paid or quota-bound model, so no amount of traffic can use up the API key. */
@Component
public class AiQuota {

    private static final String ALL = "all";

    private final RateLimiter perMinute;
    private final RateLimiter perDay;

    @Autowired
    public AiQuota(RateLimitProperties properties) {
        this(properties, Clock.systemUTC());
    }

    public AiQuota(RateLimitProperties properties, Clock clock) {
        this.perMinute = new RateLimiter(properties.aiPerMinute(), Duration.ofMinutes(1), clock);
        this.perDay = new RateLimiter(properties.aiPerDay(), Duration.ofDays(1), clock);
    }

    /** Call before each request to the model. */
    public void acquire() {
        if (!perMinute.tryAcquire(ALL).isZero()) {
            throw new LlmUnavailableException("AI call limit reached. Try again in a minute.");
        }
        if (!perDay.tryAcquire(ALL).isZero()) {
            throw new LlmUnavailableException("Daily AI call limit reached. Try again tomorrow.");
        }
    }
}
