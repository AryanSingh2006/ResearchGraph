package com.researchgraph.graph;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.graph.GraphDtos.ImportItem;
import com.researchgraph.graph.GraphDtos.ImportRequest;
import com.researchgraph.graph.GraphDtos.ImportResponse;
import com.researchgraph.graph.GraphDtos.NodeCreateRequest;
import com.researchgraph.graph.GraphDtos.NodeDetail;
import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.GraphDtos.NodeUpdateRequest;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class NodeService {

    private final NodeRepository nodeRepository;
    private final TagRepository tagRepository;
    private final NoteRepository noteRepository;
    private final GraphLookup lookup;
    private final MapEventService events;

    //List all the node present in the particular workspace(type, topicId, tagId are optional if not provided it will show all the nodes in that workspace)
    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<NodeSummary> list(UUID workspaceId, NodeType type, UUID topicId, UUID tagId) {
        Specification<Node> spec = (node, query, cb) -> cb.equal(node.get("workspaceId"), workspaceId);
        if (type != null) {
            spec = spec.and((node, query, cb) -> cb.equal(node.get("type"), type));
        }
        if (topicId != null) {
            spec = spec.and((node, query, cb) -> cb.equal(node.get("topicId"), topicId));
        }
        if (tagId != null) {
            spec = spec.and((node, query, cb) -> cb.equal(node.join("tags").get("id"), tagId));
        }
        return nodeRepository.findAll(spec, Sort.by("createdAt")).stream().map(NodeSummary::from).toList();
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public NodeDetail get(UUID workspaceId, UUID nodeId) {
        Node node = lookup.node(workspaceId, nodeId);
        return NodeDetail.from(node, noteRepository.findByNodeIdOrderByCreatedAtAsc(nodeId));
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public NodeSummary create(UUID workspaceId, NodeCreateRequest request) {
        if (request.topicId() != null) {
            lookup.topic(workspaceId, request.topicId());
        }
        Node node = new Node();
        node.setWorkspaceId(workspaceId);
        node.setType(request.type());
        node.setTitle(request.title().trim());
        node.setUrl(blankToNull(request.url()));
        node.setSummary(blankToNull(request.summary()));
        node.setContent(blankToNull(request.content()));
        if (request.metadata() != null) {
            node.setMetadata(new HashMap<>(request.metadata()));
        }
        node.setPosX(request.posX() == null ? 0 : request.posX());
        node.setPosY(request.posY() == null ? 0 : request.posY());
        node.setImportance(request.importance() == null ? 0 : request.importance());
        node.setTopicId(request.topicId());
        return NodeSummary.from(save(node, null));
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public NodeSummary update(UUID workspaceId, UUID nodeId, NodeUpdateRequest request) {
        Node node = lookup.node(workspaceId, nodeId);
        Map<String, Object> changes = new LinkedHashMap<>();
        boolean textChanged = false;

        if (request.title() != null && !request.title().trim().equals(node.getTitle())) {
            node.setTitle(request.title().trim());
            changes.put("title", node.getTitle());
            textChanged = true;
        }
        if (request.url() != null && !Objects.equals(blankToNull(request.url()), node.getUrl())) {
            node.setUrl(blankToNull(request.url()));
            changes.put("url", node.getUrl());
        }
        if (request.summary() != null && !Objects.equals(blankToNull(request.summary()), node.getSummary())) {
            node.setSummary(blankToNull(request.summary()));
            changes.put("summary", node.getSummary());
            textChanged = true;
        }
        if (request.content() != null && !Objects.equals(blankToNull(request.content()), node.getContent())) {
            node.setContent(blankToNull(request.content()));
            // content can be huge; the event only notes that it changed
            changes.put("contentChanged", true);
            textChanged = true;
        }
        if (request.metadata() != null) {
            node.setMetadata(new HashMap<>(request.metadata()));
            changes.put("metadata", node.getMetadata());
        }
        if (request.posX() != null) {
            node.setPosX(request.posX());
            changes.put("posX", request.posX());
        }
        if (request.posY() != null) {
            node.setPosY(request.posY());
            changes.put("posY", request.posY());
        }
        if (request.importance() != null) {
            node.setImportance(request.importance());
            changes.put("importance", request.importance());
        }
        if (Boolean.TRUE.equals(request.clearTopic())) {
            node.setTopicId(null);
            changes.put("topicId", null);
        } else if (request.topicId() != null) {
            node.setTopicId(lookup.topic(workspaceId, request.topicId()).getId());
            changes.put("topicId", node.getTopicId());
        }
        if (textChanged) {
            // the old embedding describes the old text; the Librarian recomputes it
            node.setEmbedding(null);
        }
        nodeRepository.saveAndFlush(node);
        if (!changes.isEmpty()) {
            events.record(workspaceId, MapEventType.NODE_UPDATED, nodeId, changes);
        }
        return NodeSummary.from(node);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId, UUID nodeId) {
        Node node = lookup.node(workspaceId, nodeId);
        nodeRepository.delete(node);
        events.record(workspaceId, MapEventType.NODE_DELETED, nodeId, payload("title", node.getTitle()));
    }

    /** Replaces the node's tags with exactly this set. */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public NodeSummary setTags(UUID workspaceId, UUID nodeId, List<UUID> tagIds) {
        Node node = lookup.node(workspaceId, nodeId);
        Set<UUID> wanted = new LinkedHashSet<>(tagIds);
        List<Tag> tags = tagRepository.findByWorkspaceIdAndIdIn(workspaceId, wanted);
        if (tags.size() != wanted.size()) {
            throw ApiException.notFound("Tag not found");
        }
        node.getTags().clear();
        node.getTags().addAll(tags);
        nodeRepository.saveAndFlush(node);
        events.record(workspaceId, MapEventType.NODE_TAGS_SET, nodeId, payload("tagIds", List.copyOf(wanted)));
        return NodeSummary.from(node);
    }

    /**
     * Bulk add from the Chrome extension. A URL already in the workspace, or repeated in the same batch,
     * is skipped instead of failing the whole import.
     */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ImportResponse importItems(UUID workspaceId, ImportRequest request) {
        if (request.topicId() != null) {
            lookup.topic(workspaceId, request.topicId());
        }
        List<String> urls = request.items().stream().map(item -> item.url().trim()).toList();
        Set<String> seen = new HashSet<>(nodeRepository.findExistingUrls(workspaceId, urls));

        List<NodeSummary> created = new ArrayList<>();
        List<String> skipped = new ArrayList<>();
        for (ImportItem item : request.items()) {
            String url = item.url().trim();
            if (!seen.add(url)) {
                skipped.add(url);
                continue;
            }
            Node node = new Node();
            node.setWorkspaceId(workspaceId);
            node.setType(item.type() == null ? NodeType.PAGE : item.type());
            node.setTitle(item.title().trim());
            node.setUrl(url);
            node.setSummary(blankToNull(item.summary()));
            if (item.metadata() != null) {
                node.setMetadata(new HashMap<>(item.metadata()));
            }
            node.setTopicId(request.topicId());
            created.add(NodeSummary.from(save(node, "import")));
        }
        return new ImportResponse(created, skipped);
    }

    private Node save(Node node, String source) {
        node.setCreatedBy(CurrentUser.id());
        nodeRepository.saveAndFlush(node);
        Map<String, Object> payload = payload("type", node.getType(), "title", node.getTitle(),
                "url", node.getUrl(), "topicId", node.getTopicId());
        if (source != null) {
            payload.put("source", source);
        }
        events.record(node.getWorkspaceId(), MapEventType.NODE_CREATED, node.getId(), payload);
        return node;
    }

    static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
