package com.researchgraph.timeline;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentRepository;
import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.common.ApiException;
import com.researchgraph.timeline.TimelineDtos.Actor;
import com.researchgraph.timeline.TimelineDtos.ActorKind;
import com.researchgraph.timeline.TimelineDtos.TimelineEvent;
import com.researchgraph.timeline.TimelineDtos.TimelinePage;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Reads the map_events log page by page, so the web app can replay how the map grew. */
@Service
@RequiredArgsConstructor
public class TimelineService {

    public static final int DEFAULT_LIMIT = 500;
    public static final int MAX_LIMIT = 2000;

    // stand-ins for a missing from / to, so the query needs no null checks
    private static final Instant EARLIEST = Instant.EPOCH;
    private static final Instant LATEST = Instant.parse("9999-12-31T23:59:59Z");

    private final MapEventRepository eventRepository;
    private final UserRepository userRepository;
    private final AgentRepository agentRepository;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public TimelinePage page(UUID workspaceId, Long afterId, Integer limit, Instant from, Instant to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw ApiException.badRequest("'from' must not be after 'to'");
        }
        int size = Math.min(limit == null ? DEFAULT_LIMIT : limit, MAX_LIMIT);
        // one row more than asked for tells whether another page follows
        List<MapEvent> rows = eventRepository.page(workspaceId, afterId == null ? 0 : afterId,
                from == null ? EARLIEST : from, to == null ? LATEST : to, PageRequest.of(0, size + 1));
        boolean more = rows.size() > size;
        List<MapEvent> events = more ? rows.subList(0, size) : rows;

        Map<UUID, String> userNames = userRepository.findAllById(ids(events, MapEvent::getActorUserId)).stream()
                .collect(Collectors.toMap(User::getId, User::getDisplayName));
        Map<UUID, String> agentNames = agentRepository.findAllById(ids(events, MapEvent::getActorAgentId)).stream()
                .collect(Collectors.toMap(Agent::getId, Agent::getName));

        List<TimelineEvent> out = events.stream().map(event -> new TimelineEvent(event.getId(), event.getEventType(),
                event.getEntityType(), event.getEntityId(), actor(event, userNames, agentNames), event.getPayload(),
                event.getCreatedAt())).toList();
        return new TimelinePage(out, more ? events.get(events.size() - 1).getId() : null);
    }

    private static List<UUID> ids(List<MapEvent> events, Function<MapEvent, UUID> field) {
        return events.stream().map(field).filter(Objects::nonNull).distinct().toList();
    }

    private static Actor actor(MapEvent event, Map<UUID, String> userNames, Map<UUID, String> agentNames) {
        if (event.getActorAgentId() != null) {
            return new Actor(ActorKind.AGENT, event.getActorAgentId(), agentNames.get(event.getActorAgentId()));
        }
        if (event.getActorUserId() != null) {
            return new Actor(ActorKind.USER, event.getActorUserId(), userNames.get(event.getActorUserId()));
        }
        return null;
    }
}
