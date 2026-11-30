package com.researchgraph.memory;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MemoryEntryRepository extends JpaRepository<MemoryEntry, UUID> {

    List<MemoryEntry> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId);

    List<MemoryEntry> findByRunId(UUID runId);
}
