package com.researchgraph.timeline;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MapEventRepository extends JpaRepository<MapEvent, Long> {

    List<MapEvent> findByWorkspaceIdOrderByIdAsc(UUID workspaceId);

    List<MapEvent> findByWorkspaceIdAndCreatedAtBetweenOrderByIdAsc(UUID workspaceId, Instant from, Instant to);

    /** Did the user change this suggested link before deciding on it? (lowers the Linker's reward to 0.6) */
    @Query(value = """
            select exists (select 1 from map_events
                           where entity_id = :edgeId and event_type = 'EDGE_UPDATED'
                             and payload ->> 'whileSuggested' = 'true')
            """, nativeQuery = true)
    boolean wasEditedWhileSuggested(@Param("edgeId") UUID edgeId);
}
