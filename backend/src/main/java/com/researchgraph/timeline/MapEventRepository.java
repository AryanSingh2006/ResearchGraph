package com.researchgraph.timeline;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MapEventRepository extends JpaRepository<MapEvent, Long> {

    List<MapEvent> findByWorkspaceIdOrderByIdAsc(UUID workspaceId);

    List<MapEvent> findByWorkspaceIdAndCreatedAtBetweenOrderByIdAsc(UUID workspaceId, Instant from, Instant to);
}
