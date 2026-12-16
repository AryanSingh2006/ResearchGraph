package com.researchgraph.graph;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.common.ApiException;
import com.researchgraph.graph.GraphDtos.EdgeCreateRequest;
import com.researchgraph.graph.GraphDtos.EdgeResponse;
import com.researchgraph.graph.GraphDtos.EdgeUpdateRequest;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Links between nodes. Links the user draws are ACCEPTED right away. Links suggested by agents (phase 5/6)
 * start as SUGGESTED and the user accepts, edits or rejects them. Rejected links are kept so agents can learn.
 */
@Service
@RequiredArgsConstructor
public class EdgeService {

    private final EdgeRepository edgeRepository;
    private final GraphLookup lookup;
    private final MapEventService events;
    private final ApplicationEventPublisher publisher;

    //List all the edge present in the workspace
    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<EdgeResponse> list(UUID workspaceId, EdgeStatus status) {
        List<Edge> edges = status == null
                ? edgeRepository.findByWorkspaceId(workspaceId)
                : edgeRepository.findByWorkspaceIdAndStatus(workspaceId, status);
        return edges.stream().map(EdgeResponse::from).toList();
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public EdgeResponse create(UUID workspaceId, EdgeCreateRequest request) {
        if (request.sourceId().equals(request.targetId())) {
            throw ApiException.badRequest("A link needs two different nodes");
        }
        lookup.node(workspaceId, request.sourceId());
        lookup.node(workspaceId, request.targetId());

        Edge edge = new Edge();
        edge.setWorkspaceId(workspaceId);
        edge.setSourceId(request.sourceId());
        edge.setTargetId(request.targetId());
        if (request.type() != null) {
            edge.setType(request.type().trim());
        }
        edge.setLabel(NodeService.blankToNull(request.label()));
        edge.setReason(NodeService.blankToNull(request.reason()));
        edge.setStatus(EdgeStatus.ACCEPTED);
        edgeRepository.saveAndFlush(edge);
        events.record(workspaceId, MapEventType.EDGE_CREATED, edge.getId(), payload(
                "sourceId", edge.getSourceId(), "targetId", edge.getTargetId(),
                "type", edge.getType(), "label", edge.getLabel()));
        return EdgeResponse.from(edge);
    }

    /** Editing a suggestion before accepting it is recorded, because it earns the agent a lower reward. */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public EdgeResponse update(UUID workspaceId, UUID edgeId, EdgeUpdateRequest request) {
        Edge edge = lookup.edge(workspaceId, edgeId);
        Map<String, Object> changes = new LinkedHashMap<>();
        if (request.type() != null) {
            edge.setType(request.type().trim());
            changes.put("type", edge.getType());
        }
        if (request.label() != null) {
            edge.setLabel(NodeService.blankToNull(request.label()));
            changes.put("label", edge.getLabel());
        }
        if (request.reason() != null) {
            edge.setReason(NodeService.blankToNull(request.reason()));
            changes.put("reason", edge.getReason());
        }
        edgeRepository.saveAndFlush(edge);
        if (!changes.isEmpty()) {
            changes.put("whileSuggested", edge.getStatus() == EdgeStatus.SUGGESTED);
            events.record(workspaceId, MapEventType.EDGE_UPDATED, edgeId, changes);
        }
        return EdgeResponse.from(edge);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public EdgeResponse accept(UUID workspaceId, UUID edgeId) {
        return decide(workspaceId, edgeId, EdgeStatus.ACCEPTED, MapEventType.EDGE_ACCEPTED);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public EdgeResponse reject(UUID workspaceId, UUID edgeId) {
        return decide(workspaceId, edgeId, EdgeStatus.REJECTED, MapEventType.EDGE_REJECTED);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId, UUID edgeId) {
        Edge edge = lookup.edge(workspaceId, edgeId);
        edgeRepository.delete(edge);
        events.record(workspaceId, MapEventType.EDGE_DELETED, edgeId,
                payload("sourceId", edge.getSourceId(), "targetId", edge.getTargetId()));
    }

    private EdgeResponse decide(UUID workspaceId, UUID edgeId, EdgeStatus decision, MapEventType eventType) {
        Edge edge = lookup.edge(workspaceId, edgeId);
        if (edge.getStatus() != EdgeStatus.SUGGESTED) {
            throw ApiException.conflict("Only suggested links can be accepted or rejected; this one is "
                    + edge.getStatus());
        }
        edge.setStatus(decision);
        edgeRepository.saveAndFlush(edge);
        events.record(workspaceId, eventType, edgeId, payload(
                "sourceId", edge.getSourceId(), "targetId", edge.getTargetId(),
                "createdByAgent", edge.getCreatedByAgent()));
        // listeners run in this transaction, so the decision and the agent's reward are saved together
        publisher.publishEvent(new LinkDecidedEvent(workspaceId, edgeId, edge.getCreatedByAgent(), decision));
        return EdgeResponse.from(edge);
    }
}
