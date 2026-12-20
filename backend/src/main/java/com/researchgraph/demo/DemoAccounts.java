package com.researchgraph.demo;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Tells whether a workspace belongs to a throwaway demo account. */
@Component
@RequiredArgsConstructor
public class DemoAccounts {

    private final JdbcTemplate jdbc;

    /** The demo user who owns the workspace, or empty for an ordinary workspace. */
    public Optional<UUID> demoOwnerOf(UUID workspaceId) {
        List<UUID> owners = jdbc.queryForList(
                "SELECT u.id FROM workspaces w JOIN users u ON u.id = w.owner_id WHERE w.id = ? AND u.is_demo",
                UUID.class, workspaceId);
        return owners.stream().findFirst();
    }
}
