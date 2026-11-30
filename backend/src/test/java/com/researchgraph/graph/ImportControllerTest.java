package com.researchgraph.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ImportControllerTest extends ApiTestBase {

    private static final String IMPORT = "/api/v1/workspaces/{id}/import";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void importsNewUrlsAndSkipsKnownOnes() throws Exception {
        createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Already here", "url", "https://a.example/paper"));
        UUID topicId = createId(owner, Map.of("name", "From my tabs"), "/api/v1/workspaces/{id}/topics", workspaceId);

        postAs(owner, Map.of("topicId", topicId, "items", List.of(
                Map.of("url", "https://a.example/paper", "title", "Duplicate of existing"),
                Map.of("url", "https://b.example/blog", "title", "Blog post", "summary", "About dropout"),
                Map.of("url", "https://b.example/blog", "title", "Same tab twice"),
                Map.of("url", "https://c.example/data", "title", "Two moons", "type", "DATASET"))), IMPORT, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.created.length()").value(2))
                .andExpect(jsonPath("$.created[0].type").value("PAGE"))
                .andExpect(jsonPath("$.created[0].topicId").value(topicId.toString()))
                .andExpect(jsonPath("$.created[1].type").value("DATASET"))
                .andExpect(jsonPath("$.skipped[0]").value("https://a.example/paper"))
                .andExpect(jsonPath("$.skipped[1]").value("https://b.example/blog"));

        getAs(owner, "/api/v1/workspaces/{id}/nodes", workspaceId).andExpect(jsonPath("$.length()").value(3));
        Integer importEvents = jdbc.queryForObject(
                "select count(*) from map_events where workspace_id = ? and payload ->> 'source' = 'import'",
                Integer.class, workspaceId);
        assertThat(importEvents).isEqualTo(2);
    }

    @Test
    void validatesTheBatch() throws Exception {
        postAs(owner, Map.of("items", List.of()), IMPORT, workspaceId).andExpect(status().isBadRequest());
        List<Map<String, String>> tooMany = IntStream.range(0, 201)
                .mapToObj(i -> Map.of("url", "https://x.example/" + i, "title", "Tab " + i)).toList();
        postAs(owner, Map.of("items", tooMany), IMPORT, workspaceId).andExpect(status().isBadRequest());
        postAs(owner, Map.of("items", List.of(Map.of("url", "chrome://settings", "title", "Settings"))), IMPORT, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details['items[0].url']").exists());
        postAs(owner, Map.of("items", List.of(Map.of("url", "https://x.example"))), IMPORT, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details['items[0].title']").exists());
    }

    @Test
    void viewerCannotImport() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");

        postAs(viewer, Map.of("items", List.of(Map.of("url", "https://x.example", "title", "x"))), IMPORT, workspaceId)
                .andExpect(status().isForbidden());
    }
}
