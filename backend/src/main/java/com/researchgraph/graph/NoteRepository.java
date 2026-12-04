package com.researchgraph.graph;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NoteRepository extends JpaRepository<Note, UUID> {

    List<Note> findByNodeIdOrderByCreatedAtAsc(UUID nodeId);

    List<Note> findByWorkspaceIdOrderByCreatedAtAsc(UUID workspaceId);

    Optional<Note> findByIdAndWorkspaceId(UUID id, UUID workspaceId);

    @Query(value = """
            select n.* from notes n
            where n.workspace_id = :workspaceId
              and n.search_vector @@ websearch_to_tsquery('english', :q)
            order by ts_rank(n.search_vector, websearch_to_tsquery('english', :q)) desc
            limit :limit
            """, nativeQuery = true)
    List<Note> searchText(@Param("workspaceId") UUID workspaceId, @Param("q") String q, @Param("limit") int limit);
}
