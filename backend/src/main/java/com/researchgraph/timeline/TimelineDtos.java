package com.researchgraph.timeline;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class TimelineDtos {

    private TimelineDtos() {
    }

    public enum ActorKind { USER, AGENT }

    /** Who made a change; null on an event whose user or agent has since been deleted. */
    public record Actor(ActorKind kind, UUID id, String name) {
    }

    public record TimelineEvent(Long id, String eventType, String entityType, UUID entityId, Actor actor,
                                Map<String, Object> payload, Instant createdAt) {
    }

    /** nextAfterId is the afterId for the next page, or null when this page is the last one. */
    public record TimelinePage(List<TimelineEvent> events, Long nextAfterId) {
    }
}
