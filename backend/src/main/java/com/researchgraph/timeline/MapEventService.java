package com.researchgraph.timeline;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.live.LiveFeed;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Writes one map_events row per change and pushes it to the live map feed. Must run inside the caller's
 * transaction, so a change and its event are saved or rolled back together.
 */
@Service
@RequiredArgsConstructor
public class MapEventService {

    private final MapEventRepository mapEventRepository;
    private final LiveFeed liveFeed;

    /** What the live map feed sends for each event. */
    public record MapEventMessage(
            Long id, String eventType, String entityType, UUID entityId,
            UUID actorUserId, UUID actorAgentId, Map<String, Object> payload, Instant createdAt) {
    }

    /** A change made by the logged-in user. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID workspaceId, MapEventType type, UUID entityId, Map<String, Object> payload) {
        save(workspaceId, type, entityId, payload, CurrentUser.id(), null);
    }

    /** A change made by an agent (no user is logged in on the agent's thread). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordByAgent(UUID workspaceId, MapEventType type, UUID entityId, Map<String, Object> payload,
                              UUID agentId) {
        save(workspaceId, type, entityId, payload, null, agentId);
    }

    private void save(UUID workspaceId, MapEventType type, UUID entityId, Map<String, Object> payload,
                      UUID userId, UUID agentId) {
        MapEvent event = new MapEvent();
        event.setWorkspaceId(workspaceId);
        event.setActorUserId(userId);
        event.setActorAgentId(agentId);
        event.setEventType(type.name());
        event.setEntityType(type.getEntityType());
        event.setEntityId(entityId);
        event.setPayload(payload);
        mapEventRepository.save(event);
        liveFeed.publish(workspaceId, LiveFeed.MAP, "MAP_EVENT", new MapEventMessage(
                event.getId(), event.getEventType(), event.getEntityType(), entityId,
                userId, agentId, payload, event.getCreatedAt()));
    }

    /** Key/value pairs to a map; unlike Map.of it accepts null values (e.g. a cleared summary). */
    public static Map<String, Object> payload(Object... keysAndValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }
}
