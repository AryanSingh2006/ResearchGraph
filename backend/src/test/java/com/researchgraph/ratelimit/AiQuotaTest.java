package com.researchgraph.ratelimit;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.demo.DemoProperties;
import com.researchgraph.llm.LlmUnavailableException;
import java.time.Duration;
import java.util.UUID;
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

    private AiQuota withDemoLimits(int perAccount, int perDay, int sharedPerDay) {
        return new AiQuota(new RateLimitProperties(1, 1, 1, 100, sharedPerDay),
                new DemoProperties(true, Duration.ofHours(24), Duration.ofHours(1), perAccount, perDay), clock);
    }

    @Test
    void oneDemoAccountHasItsOwnSmallAllowanceAndTheRestAreNotAffected() {
        AiQuota quota = withDemoLimits(2, 50, 100);
        UUID visitor = UUID.randomUUID();
        try (AiQuota.Scope ignored = quota.forDemoAccount(visitor)) {
            quota.acquire();
            quota.acquire();
            assertThatThrownBy(quota::acquire).isInstanceOf(LlmUnavailableException.class)
                    .hasMessageContaining("demo has used its AI allowance");
        }
        try (AiQuota.Scope ignored = quota.forDemoAccount(UUID.randomUUID())) {
            assertThatCode(quota::acquire).doesNotThrowAnyException();
        }
        // real users are not counted against the demo limits
        assertThatCode(quota::acquire).doesNotThrowAnyException();
        assertThatCode(quota::acquire).doesNotThrowAnyException();
        assertThatCode(quota::acquire).doesNotThrowAnyException();
    }

    @Test
    void allDemosTogetherStopAtTheirDailyPoolWhileRealUsersKeepTheRest() {
        AiQuota quota = withDemoLimits(10, 3, 4);
        for (int i = 0; i < 3; i++) {
            try (AiQuota.Scope ignored = quota.forDemoAccount(UUID.randomUUID())) {
                quota.acquire();
            }
        }
        try (AiQuota.Scope ignored = quota.forDemoAccount(UUID.randomUUID())) {
            assertThatThrownBy(quota::acquire).isInstanceOf(LlmUnavailableException.class)
                    .hasMessageContaining("allowance for today");
        }
        // 3 of the 4 shared calls went to demos, and the refused demo call took none
        assertThatCode(quota::acquire).doesNotThrowAnyException();
        assertThatThrownBy(quota::acquire).isInstanceOf(LlmUnavailableException.class).hasMessageContaining("Daily");
    }

    @Test
    void theScopeEndsWhenItIsClosed() {
        AiQuota quota = withDemoLimits(1, 50, 100);
        try (AiQuota.Scope ignored = quota.forDemoAccount(UUID.randomUUID())) {
            quota.acquire();
        }
        assertThatCode(quota::acquire).doesNotThrowAnyException();
        assertThatCode(quota::acquire).doesNotThrowAnyException();
    }
}
