package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.EdgeResponse;
import com.researchgraph.graph.GraphDtos.MapSnapshot;
import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.GraphDtos.TopicResponse;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The whole map in one response: nodes without content, links and topics.
 * {@link #snapshot} is the share-link view (accepted links only, no role check: callers check the link);
 * {@link #forMember} is the member view and also returns suggested links.
 */
@Service
@RequiredArgsConstructor
public class MapSnapshotService {

    private final NodeRepository nodeRepository;
    private final EdgeRepository edgeRepository;
    private final TopicRepository topicRepository;

    @Transactional(readOnly = true)
    public MapSnapshot snapshot(UUID workspaceId) {
        return new MapSnapshot(
                nodeRepository.findByWorkspaceId(workspaceId).stream().map(NodeSummary::from).toList(),
                edgeRepository.findByWorkspaceIdAndStatus(workspaceId, EdgeStatus.ACCEPTED).stream()
                        .map(EdgeResponse::from).toList(),
                topicRepository.findByWorkspaceId(workspaceId).stream().map(TopicResponse::from).toList());
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public MapSnapshot forMember(UUID workspaceId) {
        return new MapSnapshot(
                nodeRepository.findByWorkspaceId(workspaceId).stream().map(NodeSummary::from).toList(),
                edgeRepository.findByWorkspaceId(workspaceId).stream()
                        .filter(edge -> edge.getStatus() != EdgeStatus.REJECTED)
                        .map(EdgeResponse::from).toList(),
                topicRepository.findByWorkspaceId(workspaceId).stream().map(TopicResponse::from).toList());
    }
}
