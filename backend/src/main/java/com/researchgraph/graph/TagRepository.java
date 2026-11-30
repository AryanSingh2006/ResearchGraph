package com.researchgraph.graph;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TagRepository extends JpaRepository<Tag, UUID> {

    List<Tag> findByWorkspaceId(UUID workspaceId);

    Optional<Tag> findByWorkspaceIdAndName(UUID workspaceId, String name);

    Optional<Tag> findByIdAndWorkspaceId(UUID id, UUID workspaceId);

    List<Tag> findByWorkspaceIdAndIdIn(UUID workspaceId, Collection<UUID> ids);

    /** Substring match, plus trigram similarity so small typos still hit. */
    @Query(value = """
            select t.* from tags t
            where t.workspace_id = :workspaceId
              and (t.name ilike '%' || :q || '%' or t.name % :q)
            order by similarity(t.name, :q) desc
            limit :limit
            """, nativeQuery = true)
    List<Tag> searchName(@Param("workspaceId") UUID workspaceId, @Param("q") String q, @Param("limit") int limit);
}
