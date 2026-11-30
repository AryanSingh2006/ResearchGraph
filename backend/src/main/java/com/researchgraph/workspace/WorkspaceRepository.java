package com.researchgraph.workspace;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WorkspaceRepository extends JpaRepository<Workspace, UUID> {

    @Query("""
            select w from Workspace w
            where w.id in (select m.workspaceId from WorkspaceMember m where m.userId = :userId)
            order by w.updatedAt desc
            """)
    List<Workspace> findAllForMember(@Param("userId") UUID userId);
}
