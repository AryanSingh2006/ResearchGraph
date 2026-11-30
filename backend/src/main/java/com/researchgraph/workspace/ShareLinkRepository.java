package com.researchgraph.workspace;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ShareLinkRepository extends JpaRepository<ShareLink, UUID> {

    Optional<ShareLink> findByTokenAndRevokedFalse(String token);

    Optional<ShareLink> findByIdAndWorkspaceId(UUID id, UUID workspaceId);

    List<ShareLink> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId);
}
