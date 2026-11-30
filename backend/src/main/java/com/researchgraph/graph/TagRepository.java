package com.researchgraph.graph;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TagRepository extends JpaRepository<Tag, UUID> {

    List<Tag> findByWorkspaceId(UUID workspaceId);

    Optional<Tag> findByWorkspaceIdAndName(UUID workspaceId, String name);
}
