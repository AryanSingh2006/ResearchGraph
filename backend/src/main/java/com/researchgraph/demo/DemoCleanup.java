package com.researchgraph.demo;

import java.sql.Timestamp;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Deletes demo accounts older than the configured lifetime, with their workspaces and everything in them. */
@Slf4j
@Component
@RequiredArgsConstructor
public class DemoCleanup {

    private final JdbcTemplate jdbc;
    private final DemoProperties properties;

    @Scheduled(initialDelayString = "${researchgraph.demo.cleanup-every:1h}",
            fixedDelayString = "${researchgraph.demo.cleanup-every:1h}")
    public void run() {
        int removed = removeCreatedBefore(Instant.now().minus(properties.ttl()));
        if (removed > 0) {
            log.info("Removed {} expired demo accounts", removed);
        }
    }

    /** Returns how many demo users were deleted. Workspace rows have no cascade from users, so they go first. */
    @Transactional
    public int removeCreatedBefore(Instant cutoff) {
        Timestamp limit = Timestamp.from(cutoff);
        jdbc.update("DELETE FROM workspaces WHERE owner_id IN "
                + "(SELECT id FROM users WHERE is_demo AND created_at < ?)", limit);
        return jdbc.update("DELETE FROM users WHERE is_demo AND created_at < ?", limit);
    }
}
