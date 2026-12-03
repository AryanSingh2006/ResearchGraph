package com.researchgraph.graph;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;

class MapControllerTest extends ApiTestBase {

    private static final String MAP = "/api/v1/workspaces/{id}/map";
    private static final String EDGES = "/api/v1/workspaces/{id}/edges";

    @Test
    void mapHasNodesTopicsAndEveryLinkExceptRejected() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        UUID paper = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout", "content", "long text"));
        UUID question = createNode(owner, workspaceId, "Does dropout help?");
        UUID dataset = createNode(owner, workspaceId, "two moons");
        createId(owner, Map.of("name", "Regularisation", "color", "#A1B2C3"), "/api/v1/workspaces/{id}/topics", workspaceId);
        UUID accepted = createId(owner, Map.of("sourceId", paper, "targetId", question, "type", "ANSWERS"), EDGES, workspaceId);
        UUID suggested = createId(owner, Map.of("sourceId", paper, "targetId", dataset, "type", "USES"), EDGES, workspaceId);
        UUID rejected = createId(owner, Map.of("sourceId", question, "targetId", dataset, "type", "USES"), EDGES, workspaceId);
        jdbc.update("update edges set status = 'SUGGESTED' where id = ?", suggested);
        jdbc.update("update edges set status = 'REJECTED' where id = ?", rejected);

        getAs(owner, MAP, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nodes.length()").value(3))
                .andExpect(jsonPath("$.nodes[0].content").doesNotExist())
                .andExpect(jsonPath("$.topics[0].name").value("Regularisation"))
                .andExpect(jsonPath("$.edges[*].id").value(Matchers.containsInAnyOrder(
                        accepted.toString(), suggested.toString())));
    }

    @Test
    void viewersMayReadStrangersMayNot() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");

        getAs(viewer, MAP, workspaceId).andExpect(status().isOk());
        getAs(register(), MAP, workspaceId).andExpect(status().isForbidden());
    }
}
