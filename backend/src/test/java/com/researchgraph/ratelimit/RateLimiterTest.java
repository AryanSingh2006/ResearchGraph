package com.researchgraph.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

    private final MutableClock clock = new MutableClock();
    private final RateLimiter limiter = new RateLimiter(2, Duration.ofMinutes(1), clock);

    @Test
    void allowsUpToTheLimitThenSaysHowLongToWait() {
        assertThat(limiter.tryAcquire("a")).isZero();
        assertThat(limiter.tryAcquire("a")).isZero();
        clock.advance(Duration.ofSeconds(20));

        assertThat(limiter.tryAcquire("a")).isEqualTo(Duration.ofSeconds(40));
    }

    @Test
    void eachKeyHasItsOwnCount() {
        limiter.tryAcquire("a");
        limiter.tryAcquire("a");

        assertThat(limiter.tryAcquire("b")).isZero();
    }

    @Test
    void startsAgainWhenTheWindowEnds() {
        limiter.tryAcquire("a");
        limiter.tryAcquire("a");
        limiter.tryAcquire("a");
        clock.advance(Duration.ofMinutes(1));

        assertThat(limiter.tryAcquire("a")).isZero();
    }
}
