package com.researchgraph.search;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class SearchControllerTest extends ApiTestBase {

    private static final String SEARCH = "/api/v1/workspaces/{id}/search?q={q}";

    private TestUser owner;
    private UUID workspaceId;
    private UUID paper;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        paper = createNode(owner, workspaceId, Map.of("type", "PAPER",
                "title", "Dropout: A Simple Way to Prevent Neural Networks from Overfitting",
                "summary", "Randomly drops units during training"));
        createNode(owner, workspaceId, Map.of("type", "DATASET", "title", "Two moons dataset"));
        createId(owner, Map.of("body", "They used a high momentum of 0.95"),
                "/api/v1/workspaces/{id}/nodes/{nodeId}/notes", workspaceId, paper);
        createId(owner, Map.of("name", "regularisation"), "/api/v1/workspaces/{id}/tags", workspaceId);
        createId(owner, Map.of("name", "Neural networks"), "/api/v1/workspaces/{id}/topics", workspaceId);
    }

    @Test
    void findsNodesByStemmedWordsAndTypos() throws Exception {
        getAs(owner, SEARCH, workspaceId, "overfit")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nodes.length()").value(1))
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "training units")
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "nueral network")
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "nueral")
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "droput")
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
    }

    @Test
    void findsNotesTagsAndTopics() throws Exception {
        getAs(owner, SEARCH, workspaceId, "momentum")
                .andExpect(jsonPath("$.notes.length()").value(1))
                .andExpect(jsonPath("$.notes[0].nodeId").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "regular")
                .andExpect(jsonPath("$.tags.length()").value(1))
                .andExpect(jsonPath("$.tags[0].name").value("regularisation"));
        getAs(owner, SEARCH, workspaceId, "neural")
                .andExpect(jsonPath("$.topics[0].name").value("Neural networks"))
                .andExpect(jsonPath("$.nodes[0].id").value(paper.toString()));
        getAs(owner, SEARCH, workspaceId, "zebra")
                .andExpect(jsonPath("$.nodes").isEmpty())
                .andExpect(jsonPath("$.notes").isEmpty())
                .andExpect(jsonPath("$.tags").isEmpty())
                .andExpect(jsonPath("$.topics").isEmpty());
    }

    @Test
    void otherWorkspacesAndOutsidersSeeNothing() throws Exception {
        UUID otherWorkspace = createWorkspace(owner);
        getAs(owner, SEARCH, otherWorkspace, "dropout").andExpect(jsonPath("$.nodes").isEmpty());
        getAs(register(), SEARCH, workspaceId, "dropout").andExpect(status().isForbidden());
    }

    @Test
    void validatesQueryAndLimit() throws Exception {
        getAs(owner, SEARCH, workspaceId, " ").andExpect(status().isBadRequest());
        getAs(owner, "/api/v1/workspaces/{id}/search", workspaceId).andExpect(status().isBadRequest());
        getAs(owner, SEARCH + "&limit=0", workspaceId, "dropout").andExpect(status().isBadRequest());
        getAs(owner, SEARCH + "&limit=51", workspaceId, "dropout").andExpect(status().isBadRequest());
        getAs(owner, SEARCH + "&limit=1", workspaceId, "dropout").andExpect(status().isOk());
    }
}
