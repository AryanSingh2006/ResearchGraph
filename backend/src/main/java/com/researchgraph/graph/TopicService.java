package com.researchgraph.graph;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.graph.GraphDtos.TopicRequest;
import com.researchgraph.graph.GraphDtos.TopicResponse;
import com.researchgraph.graph.GraphDtos.TopicUpdateRequest;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Topic groups on the canvas. Nodes move in and out through the node PATCH (topicId / clearTopic). */
@Service
@RequiredArgsConstructor
public class TopicService {

    private final TopicRepository topicRepository;
    private final GraphLookup lookup;
    private final MapEventService events;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<TopicResponse> list(UUID workspaceId) {
        return topicRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Topic::getName, String.CASE_INSENSITIVE_ORDER))
                .map(TopicResponse::from)
                .toList();
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public TopicResponse create(UUID workspaceId, TopicRequest request) {
        Topic topic = new Topic();
        topic.setWorkspaceId(workspaceId);
        topic.setName(request.name().trim());
        topic.setColor(request.color());
        topicRepository.saveAndFlush(topic);
        events.record(workspaceId, MapEventType.TOPIC_CREATED, topic.getId(),
                payload("name", topic.getName(), "color", topic.getColor()));
        return TopicResponse.from(topic);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public TopicResponse update(UUID workspaceId, UUID topicId, TopicUpdateRequest request) {
        Topic topic = lookup.topic(workspaceId, topicId);
        Map<String, Object> changes = new LinkedHashMap<>();
        if (request.name() != null) {
            topic.setName(request.name().trim());
            changes.put("name", topic.getName());
        }
        if (request.color() != null) {
            topic.setColor(request.color());
            changes.put("color", topic.getColor());
        }
        topicRepository.saveAndFlush(topic);
        if (!changes.isEmpty()) {
            events.record(workspaceId, MapEventType.TOPIC_UPDATED, topicId, changes);
        }
        return TopicResponse.from(topic);
    }

    /** The nodes stay on the map; the database sets their topic_id to null. */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId, UUID topicId) {
        Topic topic = lookup.topic(workspaceId, topicId);
        topicRepository.delete(topic);
        events.record(workspaceId, MapEventType.TOPIC_DELETED, topicId, payload("name", topic.getName()));
    }
}
