package com.researchgraph.graph;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NodeRepository extends JpaRepository<Node, UUID> {

    List<Node> findByWorkspaceId(UUID workspaceId);

    List<Node> findByWorkspaceIdAndTopicId(UUID workspaceId, UUID topicId);

    /**
     * Full text match on title/summary/content, or a fuzzy word match on the title so typos still hit.
     * "<%" is pg_trgm word similarity: works for a short query against a long title.
     */
    @Query(value = """
            select n.* from nodes n
            where n.workspace_id = :workspaceId
              and (n.search_vector @@ websearch_to_tsquery('english', :q) or :q <% n.title)
            order by ts_rank(n.search_vector, websearch_to_tsquery('english', :q)) desc,
                     word_similarity(:q, n.title) desc
            limit :limit
            """, nativeQuery = true)
    List<Node> searchText(@Param("workspaceId") UUID workspaceId, @Param("q") String q, @Param("limit") int limit);

    @Query(value = """
            select n.* from nodes n
            where n.workspace_id = :workspaceId and n.embedding is not null
            order by n.embedding <=> cast(:embedding as vector)
            limit :limit
            """, nativeQuery = true)
    List<Node> findNearestByVectorLiteral(@Param("workspaceId") UUID workspaceId,
                                         @Param("embedding") String embedding,
                                         @Param("limit") int limit);

    /** Closest nodes by cosine distance. */
    default List<Node> findNearest(UUID workspaceId, float[] embedding, int limit) {
        return findNearestByVectorLiteral(workspaceId, Arrays.toString(embedding), limit);
    }
}
