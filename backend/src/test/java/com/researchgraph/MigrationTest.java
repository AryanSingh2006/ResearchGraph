package com.researchgraph;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.support.PostgresTestBase;
import java.util.List;
import org.junit.jupiter.api.Test;

class MigrationTest extends PostgresTestBase {

    @Test
    void createsAllTables() {
        List<String> tables = jdbc.queryForList(
                "select table_name from information_schema.tables where table_schema = 'public'", String.class);

        assertThat(tables).contains(
                "users", "workspaces", "workspace_members", "share_links", "topics", "nodes", "edges",
                "tags", "node_tags", "notes", "agents", "agent_actions", "experiments", "experiment_runs",
                "fixes", "memory_entries", "map_events", "refresh_tokens", "agent_task_scores", "telegram_links");
    }

    @Test
    void installsSearchExtensions() {
        List<String> extensions = jdbc.queryForList("select extname from pg_extension", String.class);

        assertThat(extensions).contains("vector", "pg_trgm");
    }

    @Test
    void appliesEveryChangeset() {
        Integer applied = jdbc.queryForObject(
                "select count(*) from databasechangelog where exectype = 'EXECUTED'", Integer.class);

        assertThat(applied).isEqualTo(12);
    }
}
