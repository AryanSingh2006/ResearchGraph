package com.researchgraph.graph;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.common.ApiException;
import com.researchgraph.graph.GraphDtos.TagRequest;
import com.researchgraph.graph.GraphDtos.TagResponse;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class TagService {

    private final TagRepository tagRepository;
    private final GraphLookup lookup;
    private final MapEventService events;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<TagResponse> list(UUID workspaceId) {
        return tagRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Tag::getName, String.CASE_INSENSITIVE_ORDER))
                .map(TagResponse::from)
                .toList();
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public TagResponse create(UUID workspaceId, TagRequest request) {
        String name = request.name().trim();
        if (tagRepository.findByWorkspaceIdAndName(workspaceId, name).isPresent()) {
            throw ApiException.conflict("A tag with this name already exists");
        }
        Tag tag = new Tag();
        tag.setWorkspaceId(workspaceId);
        tag.setName(name);
        tag.setColor(request.color());
        tagRepository.saveAndFlush(tag);
        events.record(workspaceId, MapEventType.TAG_CREATED, tag.getId(), payload("name", name));
        return TagResponse.from(tag);
    }

    /** The database removes the tag from every node (node_tags cascade). */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId, UUID tagId) {
        Tag tag = lookup.tag(workspaceId, tagId);
        tagRepository.delete(tag);
        events.record(workspaceId, MapEventType.TAG_DELETED, tagId, payload("name", tag.getName()));
    }
}
