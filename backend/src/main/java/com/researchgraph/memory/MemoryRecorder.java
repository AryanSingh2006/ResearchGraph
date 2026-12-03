package com.researchgraph.memory;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Writes the research memory: every run outcome and every fix that worked, in the caller's transaction. */
@Component
@RequiredArgsConstructor
public class MemoryRecorder {

    private static final int MAX_SUMMARY = 2000;

    private final MemoryEntryRepository repository;

    @Transactional(propagation = Propagation.MANDATORY)
    public MemoryEntry record(UUID workspaceId, MemoryOutcome outcome, UUID runId, UUID fixId, UUID nodeId,
                              UUID agentId, String summary) {
        MemoryEntry entry = new MemoryEntry();
        entry.setWorkspaceId(workspaceId);
        entry.setOutcome(outcome);
        entry.setRunId(runId);
        entry.setFixId(fixId);
        entry.setNodeId(nodeId);
        entry.setAgentId(agentId);
        entry.setSummary(summary.length() <= MAX_SUMMARY ? summary : summary.substring(0, MAX_SUMMARY));
        return repository.save(entry);
    }
}
