package com.researchgraph.graph;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TopicRepository extends JpaRepository<Topic, UUID> {

    List<Topic> findByWorkspaceId(UUID workspaceId);

    Optional<Topic> findByIdAndWorkspaceId(UUID id, UUID workspaceId);

    /** Substring match, plus trigram similarity so small typos still hit. */
    @Query(value = """
            select t.* from topics t
            where t.workspace_id = :workspaceId
              and (t.name ilike '%' || :q || '%' or t.name % :q)
            order by similarity(t.name, :q) desc
            limit :limit
            """, nativeQuery = true)
    List<Topic> searchName(@Param("workspaceId") UUID workspaceId, @Param("q") String q, @Param("limit") int limit);
}
