package com.researchgraph.ratelimit;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.llm.LlmUnavailableException;
import java.time.Duration;
import org.junit.jupiter.api.Test;

class AiQuotaTest {

    private final MutableClock clock = new MutableClock();

    @Test
    void minuteLimitClearsAfterAMinute() {
        AiQuota quota = new AiQuota(new RateLimitProperties(1, 1, 1, 1, 10), clock);
        quota.acquire();

        assertThatThrownBy(quota::acquire).isInstanceOf(LlmUnavailableException.class).hasMessageContaining("minute");

        clock.advance(Duration.ofMinutes(1));
        assertThatCode(quota::acquire).doesNotThrowAnyException();
    }

    @Test
    void dailyLimitHoldsUntilTheNextDay() {
        AiQuota quota = new AiQuota(new RateLimitProperties(1, 1, 1, 10, 1), clock);
        quota.acquire();
        clock.advance(Duration.ofHours(1));

        assertThatThrownBy(quota::acquire).isInstanceOf(LlmUnavailableException.class).hasMessageContaining("Daily");

        clock.advance(Duration.ofDays(1));
        assertThatCode(quota::acquire).doesNotThrowAnyException();
    }
}
