package com.researchgraph.timeline;

import com.researchgraph.auth.CurrentUser;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Writes one map_events row per change. Must run inside the caller's transaction,
 * so a change and its event are saved or rolled back together.
 */
@Service
@RequiredArgsConstructor
public class MapEventService {

    private final MapEventRepository mapEventRepository;

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID workspaceId, MapEventType type, UUID entityId, Map<String, Object> payload) {
        MapEvent event = new MapEvent();
        event.setWorkspaceId(workspaceId);
        event.setActorUserId(CurrentUser.id());
        event.setEventType(type.name());
        event.setEntityType(type.getEntityType());
        event.setEntityId(entityId);
        event.setPayload(payload);
        mapEventRepository.save(event);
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
