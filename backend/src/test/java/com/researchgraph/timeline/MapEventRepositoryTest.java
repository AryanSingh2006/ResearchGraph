package com.researchgraph.timeline;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.support.PostgresTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class MapEventRepositoryTest extends PostgresTestBase {

    @Autowired
    private MapEventRepository eventRepository;

    @Test
    void replaysEventsInInsertOrder() {
        UUID workspaceId = newWorkspace().getId();
        MapEvent added = eventRepository.saveAndFlush(event(workspaceId, "NODE_ADDED"));
        MapEvent moved = eventRepository.saveAndFlush(event(workspaceId, "NODE_MOVED"));
        MapEvent linked = eventRepository.saveAndFlush(event(workspaceId, "EDGE_ACCEPTED"));
        flushAndClear();

        assertThat(eventRepository.findByWorkspaceIdOrderByIdAsc(workspaceId))
                .extracting(MapEvent::getId)
                .containsExactly(added.getId(), moved.getId(), linked.getId());
        assertThat(eventRepository.findById(moved.getId()).orElseThrow().getPayload())
                .containsEntry("x", 120);
    }

    private static MapEvent event(UUID workspaceId, String type) {
        MapEvent event = new MapEvent();
        event.setWorkspaceId(workspaceId);
        event.setEventType(type);
        event.setEntityType("NODE");
        event.setEntityId(UUID.randomUUID());
        event.setPayload(Map.of("x", 120, "y", 40));
        return event;
    }
}
