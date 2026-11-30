package com.researchgraph.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class EdgeControllerTest extends ApiTestBase {

    private static final String EDGES = "/api/v1/workspaces/{id}/edges";
    private static final String EDGE = "/api/v1/workspaces/{id}/edges/{edgeId}";

    @Autowired
    private EdgeRepository edgeRepository;

    private TestUser owner;
    private UUID workspaceId;
    private UUID paper;
    private UUID question;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        paper = createNode(owner, workspaceId, "Dropout paper");
        question = createNode(owner, workspaceId, "Does dropout help on two-moons?");
    }

    @Test
    void userDrawnLinkIsAcceptedRightAway() throws Exception {
        postAs(owner, Map.of("sourceId", question, "targetId", paper, "type", "QUESTION_ANSWER", "label", "answered by"),
                EDGES, workspaceId)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.type").value("QUESTION_ANSWER"));
        postAs(owner, Map.of("sourceId", question, "targetId", paper), EDGES, workspaceId)
                .andExpect(jsonPath("$.type").value("RELATED"));
    }

    @Test
    void rejectsBadLinks() throws Exception {
        UUID elsewhere = createNode(owner, createWorkspace(owner), "Other workspace");

        postAs(owner, Map.of("sourceId", paper, "targetId", paper), EDGES, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("A link needs two different nodes"));
        postAs(owner, Map.of("sourceId", paper, "targetId", elsewhere), EDGES, workspaceId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Node not found"));
        postAs(owner, Map.of("sourceId", paper), EDGES, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.targetId").exists());
    }

    @Test
    void acceptAndRejectSuggestedLinks() throws Exception {
        UUID first = suggest();
        UUID second = suggest();

        getAs(owner, EDGES + "?status=SUGGESTED", workspaceId).andExpect(jsonPath("$.length()").value(2));
        postAs(owner, null, EDGE + "/accept", workspaceId, first)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));
        postAs(owner, null, EDGE + "/reject", workspaceId, second)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"));

        postAs(owner, null, EDGE + "/accept", workspaceId, first)
                .andExpect(status().isConflict());
        postAs(owner, null, EDGE + "/accept", workspaceId, second)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Only suggested links can be accepted or rejected; this one is REJECTED"));

        getAs(owner, EDGES + "?status=SUGGESTED", workspaceId).andExpect(jsonPath("$.length()").value(0));
        getAs(owner, EDGES + "?status=REJECTED", workspaceId).andExpect(jsonPath("$.length()").value(1));
        assertThat(eventTypes(workspaceId)).containsSubsequence("EDGE_ACCEPTED", "EDGE_REJECTED");
    }

    @Test
    void editingASuggestionIsRecordedBeforeAccepting() throws Exception {
        UUID suggestion = suggest();

        patchAs(owner, Map.of("label", "contradicts", "type", "CONTRADICTS"), EDGE, workspaceId, suggestion)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.label").value("contradicts"))
                .andExpect(jsonPath("$.status").value("SUGGESTED"));
        postAs(owner, null, EDGE + "/accept", workspaceId, suggestion).andExpect(status().isOk());

        Boolean whileSuggested = jdbc.queryForObject(
                "select (payload ->> 'whileSuggested')::boolean from map_events where entity_id = ? and event_type = 'EDGE_UPDATED'",
                Boolean.class, suggestion);
        assertThat(whileSuggested).isTrue();
    }

    @Test
    void deleteAndRoleChecks() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        UUID suggestion = suggest();

        postAs(viewer, null, EDGE + "/accept", workspaceId, suggestion).andExpect(status().isForbidden());
        getAs(viewer, EDGES, workspaceId).andExpect(status().isOk());
        deleteAs(owner, EDGE, workspaceId, suggestion).andExpect(status().isNoContent());
        deleteAs(owner, EDGE, workspaceId, suggestion).andExpect(status().isNotFound());
        getAs(owner, EDGES + "?status=MAYBE", workspaceId).andExpect(status().isBadRequest());
    }

    /** Agents create suggestions in a later phase; here they go straight into the table. */
    private UUID suggest() {
        Edge edge = new Edge();
        edge.setWorkspaceId(workspaceId);
        edge.setSourceId(question);
        edge.setTargetId(paper);
        edge.setReason("The paper reports this experiment");
        edge.setStatus(EdgeStatus.SUGGESTED);
        return edgeRepository.saveAndFlush(edge).getId();
    }
}
