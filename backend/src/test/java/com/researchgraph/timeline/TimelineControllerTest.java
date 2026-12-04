package com.researchgraph.timeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class TimelineControllerTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";
    private static final String TIMELINE = W + "/timeline";

    @Test
    void eventsComeOldestFirstWithWhoMadeThem() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        UUID paper = createNode(owner, workspaceId, "Dropout");
        UUID question = createNode(owner, workspaceId, "Does it help?");
        Map<String, Object> agent = jdbc.queryForMap(
                "select id, name from agents where workspace_id = ? and role = 'LINKER' limit 1", workspaceId);
        jdbc.update("""
                insert into map_events (workspace_id, actor_agent_id, event_type, entity_type, entity_id, payload)
                values (?, ?, 'EDGE_CREATED', 'EDGE', ?, cast(? as jsonb))
                """, workspaceId, agent.get("id"), UUID.randomUUID(),
                "{\"sourceId\": \"" + paper + "\", \"targetId\": \"" + question + "\", \"status\": \"SUGGESTED\"}");
        String ownerName = read(getAs(owner, "/api/v1/auth/me")).get("displayName").asText();

        getAs(owner, TIMELINE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events.length()").value(3))
                .andExpect(jsonPath("$.nextAfterId").isEmpty())
                .andExpect(jsonPath("$.events[0].eventType").value("NODE_CREATED"))
                .andExpect(jsonPath("$.events[0].entityType").value("NODE"))
                .andExpect(jsonPath("$.events[0].entityId").value(paper.toString()))
                .andExpect(jsonPath("$.events[0].payload.title").value("Dropout"))
                .andExpect(jsonPath("$.events[0].actor.kind").value("USER"))
                .andExpect(jsonPath("$.events[0].actor.id").value(owner.id().toString()))
                .andExpect(jsonPath("$.events[0].actor.name").value(ownerName))
                .andExpect(jsonPath("$.events[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$.events[1].entityId").value(question.toString()))
                .andExpect(jsonPath("$.events[2].eventType").value("EDGE_CREATED"))
                .andExpect(jsonPath("$.events[2].payload.status").value("SUGGESTED"))
                .andExpect(jsonPath("$.events[2].actor.kind").value("AGENT"))
                .andExpect(jsonPath("$.events[2].actor.id").value(agent.get("id").toString()))
                .andExpect(jsonPath("$.events[2].actor.name").value(agent.get("name")));
    }

    @Test
    void pagesFollowNextAfterIdAndRespectTheTimeWindow() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        for (int i = 0; i < 5; i++) {
            createNode(owner, workspaceId, "Paper " + i);
        }

        List<String> titles = new ArrayList<>();
        Long after = 0L;
        int pages = 0;
        while (after != null) {
            JsonNode page = read(getAs(owner, TIMELINE + "?limit=2&afterId=" + after, workspaceId)
                    .andExpect(status().isOk()));
            page.get("events").forEach(e -> titles.add(e.at("/payload/title").asText()));
            after = page.get("nextAfterId").isNull() ? null : page.get("nextAfterId").asLong();
            pages++;
        }
        assertThat(titles).containsExactly("Paper 0", "Paper 1", "Paper 2", "Paper 3", "Paper 4");
        assertThat(pages).isEqualTo(3);

        List<Long> ids = jdbc.queryForList("select id from map_events where workspace_id = ? order by id",
                Long.class, workspaceId);
        jdbc.update("update map_events set created_at = ? where id = ?",
                Timestamp.from(Instant.parse("2026-03-01T12:00:00Z")), ids.get(2));
        jdbc.update("update map_events set created_at = ? where id in (?, ?)",
                Timestamp.from(Instant.parse("2026-01-01T12:00:00Z")), ids.get(0), ids.get(1));
        getAs(owner, TIMELINE + "?from=2026-02-01T00:00:00Z&to=2026-03-31T00:00:00Z", workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events.length()").value(1))
                .andExpect(jsonPath("$.events[0].payload.title").value("Paper 2"));
        getAs(owner, TIMELINE + "?to=2026-01-31T00:00:00Z", workspaceId)
                .andExpect(jsonPath("$.events.length()").value(2));
        getAs(owner, TIMELINE + "?from=2026-03-31T00:00:00Z&to=2026-01-01T00:00:00Z", workspaceId)
                .andExpect(status().isBadRequest());
        getAs(owner, TIMELINE + "?from=yesterday", workspaceId).andExpect(status().isBadRequest());
    }

    @Test
    void limitIsCappedAt2000() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        jdbc.update("""
                insert into map_events (workspace_id, actor_user_id, event_type, entity_type, entity_id, payload)
                select ?, ?, 'NODE_UPDATED', 'NODE', gen_random_uuid(), '{"posX": 1}'
                from generate_series(1, 2001)
                """, workspaceId, owner.id());

        getAs(owner, TIMELINE + "?limit=5000", workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events.length()").value(2000))
                .andExpect(jsonPath("$.nextAfterId").isNumber());
        getAs(owner, TIMELINE, workspaceId)
                .andExpect(jsonPath("$.events.length()").value(500));
        getAs(owner, TIMELINE + "?limit=0", workspaceId).andExpect(status().isBadRequest());
    }

    @Test
    void viewersMayReadStrangersMayNot() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        createNode(owner, workspaceId, "Dropout");
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");

        getAs(viewer, TIMELINE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.events.length()").value(1));
        getAs(register(), TIMELINE, workspaceId).andExpect(status().isForbidden());
        getAs(null, TIMELINE, workspaceId).andExpect(status().isUnauthorized());
    }
}
