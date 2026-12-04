package com.researchgraph.timeline;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.support.PostgresTestBase;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;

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

    @Test
    void pagesByIdAndTimeWindowOnlyInOneWorkspace() {
        UUID workspaceId = newWorkspace().getId();
        UUID otherWorkspace = newWorkspace().getId();
        MapEvent first = eventRepository.saveAndFlush(event(workspaceId, "NODE_CREATED"));
        MapEvent second = eventRepository.saveAndFlush(event(workspaceId, "NODE_UPDATED"));
        eventRepository.saveAndFlush(event(otherWorkspace, "NODE_CREATED"));
        MapEvent third = eventRepository.saveAndFlush(event(workspaceId, "EDGE_CREATED"));
        jdbc.update("update map_events set created_at = ? where id = ?", ts("2026-01-01T10:00:00Z"), first.getId());
        jdbc.update("update map_events set created_at = ? where id = ?", ts("2026-01-02T10:00:00Z"), second.getId());
        jdbc.update("update map_events set created_at = ? where id = ?", ts("2026-01-03T10:00:00Z"), third.getId());
        flushAndClear();
        Instant early = Instant.EPOCH;
        Instant late = Instant.parse("9999-12-31T23:59:59Z");

        assertThat(ids(eventRepository.page(workspaceId, 0, early, late, PageRequest.of(0, 10))))
                .containsExactly(first.getId(), second.getId(), third.getId());
        assertThat(ids(eventRepository.page(workspaceId, 0, early, late, PageRequest.of(0, 2))))
                .containsExactly(first.getId(), second.getId());
        assertThat(ids(eventRepository.page(workspaceId, second.getId(), early, late, PageRequest.of(0, 2))))
                .containsExactly(third.getId());
        assertThat(ids(eventRepository.page(workspaceId, 0, Instant.parse("2026-01-02T00:00:00Z"),
                Instant.parse("2026-01-02T23:00:00Z"), PageRequest.of(0, 10))))
                .containsExactly(second.getId());
    }

    private static List<Long> ids(List<MapEvent> events) {
        return events.stream().map(MapEvent::getId).toList();
    }

    private static java.sql.Timestamp ts(String instant) {
        return java.sql.Timestamp.from(Instant.parse(instant));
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
