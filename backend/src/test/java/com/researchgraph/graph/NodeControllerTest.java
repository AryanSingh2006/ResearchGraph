package com.researchgraph.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class NodeControllerTest extends ApiTestBase {

    private static final String NODES = "/api/v1/workspaces/{id}/nodes";
    private static final String NODE = "/api/v1/workspaces/{id}/nodes/{nodeId}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void createGetUpdateDelete() throws Exception {
        postAs(owner, Map.of("type", "PAPER", "title", "  Dropout paper  ", "url", "https://jmlr.org/papers/v15/srivastava14a.html",
                "summary", "Randomly drops units", "content", "Full text here", "importance", 5,
                "metadata", Map.of("year", 2014), "posX", 120.5, "posY", 40), NODES, workspaceId)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Dropout paper"))
                .andExpect(jsonPath("$.importance").value(5))
                .andExpect(jsonPath("$.metadata.year").value(2014))
                .andExpect(jsonPath("$.posX").value(120.5))
                .andExpect(jsonPath("$.content").doesNotExist())
                .andExpect(jsonPath("$.embedding").doesNotExist());
        UUID nodeId = UUID.fromString(read(getAs(owner, NODES, workspaceId)).get(0).get("id").asText());

        getAs(owner, NODE, workspaceId, nodeId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Full text here"))
                .andExpect(jsonPath("$.tags").isEmpty())
                .andExpect(jsonPath("$.notes").isEmpty());

        patchAs(owner, Map.of("title", "Dropout (JMLR 2014)"), NODE, workspaceId, nodeId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Dropout (JMLR 2014)"))
                .andExpect(jsonPath("$.summary").value("Randomly drops units"));
        patchAs(owner, Map.of("summary", ""), NODE, workspaceId, nodeId)
                .andExpect(jsonPath("$.summary").value((Object) null));

        deleteAs(owner, NODE, workspaceId, nodeId).andExpect(status().isNoContent());
        getAs(owner, NODE, workspaceId, nodeId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Node not found"));
    }

    @Test
    void textChangeClearsEmbeddingButMovingDoesNot() throws Exception {
        UUID nodeId = createNode(owner, workspaceId, "Dropout paper");
        jdbc.update("update nodes set embedding = array_fill(0.1::real, array[768])::vector where id = ?", nodeId);

        patchAs(owner, Map.of("posX", 300, "posY", 200), NODE, workspaceId, nodeId).andExpect(status().isOk());
        assertThat(embeddingIsNull(nodeId)).isFalse();

        patchAs(owner, Map.of("summary", "A new summary"), NODE, workspaceId, nodeId).andExpect(status().isOk());
        assertThat(embeddingIsNull(nodeId)).isTrue();
    }

    @Test
    void validatesInput() throws Exception {
        postAs(owner, Map.of("type", "PAGE", "title", "x", "url", "ftp://example.com"), NODES, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.url").value("must start with http:// or https://"));
        postAs(owner, Map.of("type", "PAGE", "title", "x", "importance", 9), NODES, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.importance").exists());
        postAs(owner, Map.of("title", "no type"), NODES, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.type").exists());
        postAs(owner, Map.of("type", "MOVIE", "title", "unknown type"), NODES, workspaceId)
                .andExpect(status().isBadRequest());
        UUID nodeId = createNode(owner, workspaceId, "Dropout paper");
        patchAs(owner, Map.of("title", "  "), NODE, workspaceId, nodeId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.title").exists());
    }

    @Test
    void idsFromAnotherWorkspaceAreNotFound() throws Exception {
        UUID otherWorkspace = createWorkspace(owner);
        UUID otherTopic = createId(owner, Map.of("name", "Elsewhere"), "/api/v1/workspaces/{id}/topics", otherWorkspace);
        UUID otherNode = createNode(owner, otherWorkspace, "Elsewhere");

        postAs(owner, Map.of("type", "PAPER", "title", "x", "topicId", otherTopic), NODES, workspaceId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Topic not found"));
        getAs(owner, NODE, workspaceId, otherNode).andExpect(status().isNotFound());
        patchAs(owner, Map.of("title", "hijack"), NODE, workspaceId, otherNode).andExpect(status().isNotFound());
        deleteAs(owner, NODE, workspaceId, otherNode).andExpect(status().isNotFound());
    }

    @Test
    void filtersByTypeTopicAndTag() throws Exception {
        UUID topicId = createId(owner, Map.of("name", "Regularisation"), "/api/v1/workspaces/{id}/topics", workspaceId);
        UUID tagId = createId(owner, Map.of("name", "must-read"), "/api/v1/workspaces/{id}/tags", workspaceId);
        UUID paper = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout", "topicId", topicId));
        UUID page = createNode(owner, workspaceId, Map.of("type", "PAGE", "title", "Blog post"));
        createNode(owner, workspaceId, Map.of("type", "DATASET", "title", "Two moons"));
        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put(NODE + "/tags", workspaceId, page), owner, Map.of("tagIds", List.of(tagId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tagIds[0]").value(tagId.toString()));

        getAs(owner, NODES + "?type=PAPER", workspaceId)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(paper.toString()));
        getAs(owner, NODES + "?topicId=" + topicId, workspaceId)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(paper.toString()));
        getAs(owner, NODES + "?tagId=" + tagId, workspaceId)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(page.toString()));
        getAs(owner, NODES, workspaceId).andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void moveNodeIntoAndOutOfTopic() throws Exception {
        UUID topicId = createId(owner, Map.of("name", "Regularisation"), "/api/v1/workspaces/{id}/topics", workspaceId);
        UUID nodeId = createNode(owner, workspaceId, "Dropout");

        patchAs(owner, Map.of("topicId", topicId), NODE, workspaceId, nodeId)
                .andExpect(jsonPath("$.topicId").value(topicId.toString()));
        patchAs(owner, Map.of("clearTopic", true), NODE, workspaceId, nodeId)
                .andExpect(jsonPath("$.topicId").value((Object) null));
    }

    @Test
    void viewerCanReadButNotWrite() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        UUID nodeId = createNode(owner, workspaceId, "Dropout");

        getAs(viewer, NODES, workspaceId).andExpect(status().isOk());
        getAs(viewer, NODE, workspaceId, nodeId).andExpect(status().isOk());
        postAs(viewer, Map.of("type", "PAGE", "title", "x"), NODES, workspaceId).andExpect(status().isForbidden());
        patchAs(viewer, Map.of("title", "x"), NODE, workspaceId, nodeId).andExpect(status().isForbidden());
        deleteAs(viewer, NODE, workspaceId, nodeId).andExpect(status().isForbidden());
        getAs(register(), NODES, workspaceId).andExpect(status().isForbidden());
    }

    @Test
    void deletingANodeRemovesItsLinksAndNotes() throws Exception {
        UUID paper = createNode(owner, workspaceId, "Dropout");
        UUID question = createNode(owner, workspaceId, "Does dropout help?");
        createId(owner, Map.of("sourceId", question, "targetId", paper), "/api/v1/workspaces/{id}/edges", workspaceId);
        createId(owner, Map.of("body", "Check table 2"), NODE + "/notes", workspaceId, paper);

        deleteAs(owner, NODE, workspaceId, paper).andExpect(status().isNoContent());

        assertThat(jdbc.queryForObject("select count(*) from edges where workspace_id = ?", Integer.class, workspaceId)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from notes where workspace_id = ?", Integer.class, workspaceId)).isZero();
    }

    private boolean embeddingIsNull(UUID nodeId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select embedding is null from nodes where id = ?", Boolean.class, nodeId));
    }
}
