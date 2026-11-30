package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.EdgeResponse;
import com.researchgraph.graph.GraphDtos.MapSnapshot;
import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.GraphDtos.TopicResponse;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The read-only map behind a share link: nodes without content, accepted links only, topics.
 * No role check here on purpose; callers must have checked the share link first.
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
}
