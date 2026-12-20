package com.researchgraph.ratelimit;

import com.researchgraph.demo.DemoProperties;
import com.researchgraph.llm.LlmUnavailableException;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Caps calls to the paid or quota-bound model, so no amount of traffic can use up the API key.
 * Work done for a demo account also counts against two smaller limits (one account, and all demos together),
 * so a visitor cannot spend the allowance meant for real users.
 */
@Component
public class AiQuota {

    private static final String ALL = "all";

    /** Set on the thread that runs an agent action for a demo account; see {@link #forDemoAccount}. */
    private static final ThreadLocal<UUID> DEMO_ACCOUNT = new ThreadLocal<>();

    private final RateLimiter perMinute;
    private final RateLimiter perDay;
    private final RateLimiter demoPerAccount;
    private final RateLimiter demoPerDay;

    @Autowired
    public AiQuota(RateLimitProperties properties, DemoProperties demo) {
        this(properties, demo, Clock.systemUTC());
    }

    public AiQuota(RateLimitProperties properties) {
        this(properties, DemoProperties.defaults(), Clock.systemUTC());
    }

    public AiQuota(RateLimitProperties properties, Clock clock) {
        this(properties, DemoProperties.defaults(), clock);
    }

    public AiQuota(RateLimitProperties properties, DemoProperties demo, Clock clock) {
        this.perMinute = new RateLimiter(properties.aiPerMinute(), Duration.ofMinutes(1), clock);
        this.perDay = new RateLimiter(properties.aiPerDay(), Duration.ofDays(1), clock);
        this.demoPerAccount = new RateLimiter(demo.aiPerAccount(), demo.ttl(), clock);
        this.demoPerDay = new RateLimiter(demo.aiPerDay(), Duration.ofDays(1), clock);
    }

    /** Call before each request to the model. */
    public void acquire() {
        UUID demoAccount = DEMO_ACCOUNT.get();
        // the demo limits come first, so a demo that is over its own limit does not use up the shared one
        if (demoAccount != null) {
            if (!demoPerAccount.tryAcquire(demoAccount.toString()).isZero()) {
                throw new LlmUnavailableException(
                        "This demo has used its AI allowance. Create an account to keep going.");
            }
            if (!demoPerDay.tryAcquire(ALL).isZero()) {
                throw new LlmUnavailableException(
                        "The demo's AI allowance for today is used up. Try again tomorrow or create an account.");
            }
        }
        if (!perMinute.tryAcquire(ALL).isZero()) {
            throw new LlmUnavailableException("AI call limit reached. Try again in a minute.");
        }
        if (!perDay.tryAcquire(ALL).isZero()) {
            throw new LlmUnavailableException("Daily AI call limit reached. Try again tomorrow.");
        }
    }

    /** Marks the current thread as working for a demo account until the returned scope is closed. */
    public Scope forDemoAccount(UUID userId) {
        UUID previous = DEMO_ACCOUNT.get();
        DEMO_ACCOUNT.set(userId);
        return () -> {
            if (previous == null) {
                DEMO_ACCOUNT.remove();
            } else {
                DEMO_ACCOUNT.set(previous);
            }
        };
    }

    @FunctionalInterface
    public interface Scope extends AutoCloseable {
        @Override
        void close();
    }
}
