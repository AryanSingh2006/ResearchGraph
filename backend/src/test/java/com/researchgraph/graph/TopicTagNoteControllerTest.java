package com.researchgraph.graph;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class TopicTagNoteControllerTest extends ApiTestBase {

    private static final String TOPICS = "/api/v1/workspaces/{id}/topics";
    private static final String TAGS = "/api/v1/workspaces/{id}/tags";
    private static final String NODE = "/api/v1/workspaces/{id}/nodes/{nodeId}";
    private static final String NOTE = "/api/v1/workspaces/{id}/notes/{noteId}";

    private TestUser owner;
    private UUID workspaceId;
    private UUID nodeId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        nodeId = createNode(owner, workspaceId, "Dropout paper");
    }

    @Test
    void topicCrudAndDeleteKeepsNodes() throws Exception {
        UUID topicId = createId(owner, Map.of("name", "Regularisation", "color", "#A1B2C3"), TOPICS, workspaceId);
        patchAs(owner, Map.of("topicId", topicId), NODE, workspaceId, nodeId).andExpect(status().isOk());

        patchAs(owner, Map.of("name", "Regularization", "color", "#00FF00"), TOPICS + "/{topicId}", workspaceId, topicId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Regularization"))
                .andExpect(jsonPath("$.color").value("#00FF00"));
        getAs(owner, TOPICS, workspaceId).andExpect(jsonPath("$.length()").value(1));
        postAs(owner, Map.of("name", "Bad colour", "color", "green"), TOPICS, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.color").exists());

        deleteAs(owner, TOPICS + "/{topicId}", workspaceId, topicId).andExpect(status().isNoContent());
        getAs(owner, NODE, workspaceId, nodeId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.topicId").value((Object) null));
    }

    @Test
    void tagsAreUniqueAndCanBeSetOnNodes() throws Exception {
        UUID mustRead = createId(owner, Map.of("name", "must-read"), TAGS, workspaceId);
        UUID baseline = createId(owner, Map.of("name", "baseline"), TAGS, workspaceId);

        postAs(owner, Map.of("name", "must-read"), TAGS, workspaceId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("A tag with this name already exists"));
        getAs(owner, TAGS, workspaceId)
                .andExpect(jsonPath("$[0].name").value("baseline"))
                .andExpect(jsonPath("$[1].name").value("must-read"));

        setTags(List.of(mustRead, baseline)).andExpect(status().isOk()).andExpect(jsonPath("$.tagIds.length()").value(2));
        setTags(List.of(baseline)).andExpect(jsonPath("$.tagIds.length()").value(1));
        getAs(owner, NODE, workspaceId, nodeId).andExpect(jsonPath("$.tags[0].name").value("baseline"));

        deleteAs(owner, TAGS + "/{tagId}", workspaceId, baseline).andExpect(status().isNoContent());
        getAs(owner, NODE, workspaceId, nodeId).andExpect(jsonPath("$.tags").isEmpty());
    }

    @Test
    void tagFromAnotherWorkspaceCannotBeSet() throws Exception {
        UUID foreignTag = createId(owner, Map.of("name", "foreign"), TAGS, createWorkspace(owner));

        setTags(List.of(foreignTag))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Tag not found"));
    }

    @Test
    void notesOnANode() throws Exception {
        UUID noteId = createId(owner, Map.of("kind", "HIGHLIGHT", "body", "Check the learning rate\nthey used",
                "quote", "We used a high momentum of 0.95"), NODE + "/notes", workspaceId, nodeId);

        getAs(owner, NODE + "/notes", workspaceId, nodeId)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].kind").value("HIGHLIGHT"))
                .andExpect(jsonPath("$[0].authorId").value(owner.id().toString()));
        patchAs(owner, Map.of("body", "Learning rate was 10"), NOTE, workspaceId, noteId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("Learning rate was 10"))
                .andExpect(jsonPath("$.quote").value("We used a high momentum of 0.95"));
        postAs(owner, Map.of("body", " "), NODE + "/notes", workspaceId, nodeId)
                .andExpect(status().isBadRequest());

        deleteAs(owner, NOTE, workspaceId, noteId).andExpect(status().isNoContent());
        getAs(owner, NODE + "/notes", workspaceId, nodeId).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void notesStayInsideTheirWorkspace() throws Exception {
        UUID otherWorkspace = createWorkspace(owner);
        UUID otherNode = createNode(owner, otherWorkspace, "Elsewhere");
        UUID otherNote = createId(owner, Map.of("body", "private"), NODE + "/notes", otherWorkspace, otherNode);

        postAs(owner, Map.of("body", "x"), NODE + "/notes", workspaceId, otherNode).andExpect(status().isNotFound());
        patchAs(owner, Map.of("body", "x"), NOTE, workspaceId, otherNote)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Note not found"));
    }

    private org.springframework.test.web.servlet.ResultActions setTags(List<UUID> tagIds) throws Exception {
        return send(put(NODE + "/tags", workspaceId, nodeId), owner, Map.of("tagIds", tagIds));
    }
}
