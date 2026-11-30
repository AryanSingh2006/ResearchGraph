package com.researchgraph.search;

import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.GraphDtos.NoteResponse;
import com.researchgraph.graph.GraphDtos.TagResponse;
import com.researchgraph.graph.GraphDtos.TopicResponse;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.graph.NoteRepository;
import com.researchgraph.graph.TagRepository;
import com.researchgraph.graph.TopicRepository;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One search box over the whole map. Nodes (pages, papers...) and notes use Postgres full text search,
 * node titles also match with typos; tags and topics match by substring or trigram similarity.
 */
@Service
@RequiredArgsConstructor
public class SearchService {

    private final NodeRepository nodeRepository;
    private final NoteRepository noteRepository;
    private final TagRepository tagRepository;
    private final TopicRepository topicRepository;

    public record SearchResponse(
            List<NodeSummary> nodes, List<NoteResponse> notes, List<TagResponse> tags, List<TopicResponse> topics) {
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public SearchResponse search(UUID workspaceId, String query, int limit) {
        String q = query.trim();
        return new SearchResponse(
                nodeRepository.searchText(workspaceId, q, limit).stream().map(NodeSummary::from).toList(),
                noteRepository.searchText(workspaceId, q, limit).stream().map(NoteResponse::from).toList(),
                tagRepository.searchName(workspaceId, q, limit).stream().map(TagResponse::from).toList(),
                topicRepository.searchName(workspaceId, q, limit).stream().map(TopicResponse::from).toList());
    }
}
