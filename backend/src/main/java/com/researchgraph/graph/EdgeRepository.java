package com.researchgraph.graph;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EdgeRepository extends JpaRepository<Edge, UUID> {

    List<Edge> findByWorkspaceId(UUID workspaceId);

    List<Edge> findByWorkspaceIdAndStatus(UUID workspaceId, EdgeStatus status);

    Optional<Edge> findByIdAndWorkspaceId(UUID id, UUID workspaceId);
}
