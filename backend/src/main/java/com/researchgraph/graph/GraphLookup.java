package com.researchgraph.graph;

import com.researchgraph.common.ApiException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Loads map objects only if they belong to the given workspace. An id from another workspace is
 * reported exactly like a missing one, so ids cannot be probed across workspaces.
 */
@Component
@RequiredArgsConstructor
public class GraphLookup {

    private final NodeRepository nodeRepository;
    private final EdgeRepository edgeRepository;
    private final TopicRepository topicRepository;
    private final TagRepository tagRepository;
    private final NoteRepository noteRepository;

    public Node node(UUID workspaceId, UUID nodeId) {
        return nodeRepository.findByIdAndWorkspaceId(nodeId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Node not found"));
    }

    public Edge edge(UUID workspaceId, UUID edgeId) {
        return edgeRepository.findByIdAndWorkspaceId(edgeId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Link not found"));
    }

    public Topic topic(UUID workspaceId, UUID topicId) {
        return topicRepository.findByIdAndWorkspaceId(topicId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Topic not found"));
    }

    public Tag tag(UUID workspaceId, UUID tagId) {
        return tagRepository.findByIdAndWorkspaceId(tagId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Tag not found"));
    }

    public Note note(UUID workspaceId, UUID noteId) {
        return noteRepository.findByIdAndWorkspaceId(noteId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Note not found"));
    }
}
