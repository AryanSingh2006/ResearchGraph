package com.researchgraph.timeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Every map change leaves exactly one event, in order, with who did it. Failed writes leave none. */
class MapEventTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    @Test
    void everyChangeIsRecordedInOrder() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);

        UUID topic = createId(owner, Map.of("name", "Regularisation"), W + "/topics", workspaceId);
        patchAs(owner, Map.of("color", "#112233"), W + "/topics/{t}", workspaceId, topic).andExpect(status().isOk());
        UUID tag = createId(owner, Map.of("name", "must-read"), W + "/tags", workspaceId);
        UUID paper = createNode(owner, workspaceId, "Dropout");
        UUID question = createNode(owner, workspaceId, "Does it help?");
        patchAs(owner, Map.of("posX", 10), W + "/nodes/{n}", workspaceId, paper).andExpect(status().isOk());
        send(put(W + "/nodes/{n}/tags", workspaceId, paper), owner, Map.of("tagIds", List.of(tag))).andExpect(status().isOk());
        UUID edge = createId(owner, Map.of("sourceId", question, "targetId", paper), W + "/edges", workspaceId);
        patchAs(owner, Map.of("label", "answers"), W + "/edges/{e}", workspaceId, edge).andExpect(status().isOk());
        UUID note = createId(owner, Map.of("body", "Read section 6"), W + "/nodes/{n}/notes", workspaceId, paper);
        patchAs(owner, Map.of("body", "Read section 7"), W + "/notes/{n}", workspaceId, note).andExpect(status().isOk());
        deleteAs(owner, W + "/notes/{n}", workspaceId, note).andExpect(status().isNoContent());
        deleteAs(owner, W + "/edges/{e}", workspaceId, edge).andExpect(status().isNoContent());
        deleteAs(owner, W + "/tags/{t}", workspaceId, tag).andExpect(status().isNoContent());
        deleteAs(owner, W + "/topics/{t}", workspaceId, topic).andExpect(status().isNoContent());
        deleteAs(owner, W + "/nodes/{n}", workspaceId, question).andExpect(status().isNoContent());

        assertThat(eventTypes(workspaceId)).containsExactly(
                "TOPIC_CREATED", "TOPIC_UPDATED", "TAG_CREATED", "NODE_CREATED", "NODE_CREATED", "NODE_UPDATED",
                "NODE_TAGS_SET", "EDGE_CREATED", "EDGE_UPDATED", "NOTE_CREATED", "NOTE_UPDATED", "NOTE_DELETED",
                "EDGE_DELETED", "TAG_DELETED", "TOPIC_DELETED", "NODE_DELETED");
        assertThat(jdbc.queryForList("select distinct actor_user_id from map_events where workspace_id = ?",
                UUID.class, workspaceId)).containsExactly(owner.id());
        assertThat(jdbc.queryForObject(
                "select (payload ->> 'posX')::float from map_events where entity_id = ? and event_type = 'NODE_UPDATED'",
                Double.class, paper)).isEqualTo(10.0);
    }

    @Test
    void readsAndFailedWritesLeaveNoEvents() throws Exception {
        TestUser owner = register();
        TestUser viewer = register();
        UUID workspaceId = createWorkspace(owner);
        addMember(owner, workspaceId, viewer, "VIEWER");
        UUID paper = createNode(owner, workspaceId, "Dropout");
        createId(owner, Map.of("name", "must-read"), W + "/tags", workspaceId);
        int before = eventTypes(workspaceId).size();

        getAs(owner, W + "/nodes", workspaceId).andExpect(status().isOk());
        postAs(owner, Map.of("name", "must-read"), W + "/tags", workspaceId).andExpect(status().isConflict());
        postAs(owner, Map.of("sourceId", paper, "targetId", paper), W + "/edges", workspaceId).andExpect(status().isBadRequest());
        patchAs(viewer, Map.of("title", "x"), W + "/nodes/{n}", workspaceId, paper).andExpect(status().isForbidden());
        patchAs(owner, Map.of(), W + "/nodes/{n}", workspaceId, paper).andExpect(status().isOk());

        assertThat(eventTypes(workspaceId)).hasSize(before);
    }
}
