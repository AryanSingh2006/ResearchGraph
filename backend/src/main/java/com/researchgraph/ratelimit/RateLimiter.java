package com.researchgraph.ratelimit;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Fixed window counter: up to {@code limit} calls per key in each window. Counts are kept in memory, so they
 * reset on restart and are not shared between several backend instances.
 */
public class RateLimiter {

    private static final int CLEANUP_SIZE = 10_000;

    private record Window(long endsAt, int used) {
    }

    private final int limit;
    private final long windowMillis;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    public RateLimiter(int limit, Duration window, Clock clock) {
        this.limit = limit;
        this.windowMillis = window.toMillis();
        this.clock = clock;
    }

    /** Counts one call. Returns zero if it is allowed, otherwise how long until the window ends. */
    public Duration tryAcquire(String key) {
        long now = clock.millis();
        if (windows.size() > CLEANUP_SIZE) {
            windows.values().removeIf(window -> window.endsAt() <= now);
        }
        // compute is atomic per key, so two requests at once cannot both take the last place
        Window window = windows.compute(key, (k, current) -> {
            if (current == null || current.endsAt() <= now) {
                return new Window(now + windowMillis, 1);
            }
            return new Window(current.endsAt(), Math.min(current.used() + 1, limit + 1));
        });
        return window.used() <= limit ? Duration.ZERO : Duration.ofMillis(window.endsAt() - now);
    }
}
