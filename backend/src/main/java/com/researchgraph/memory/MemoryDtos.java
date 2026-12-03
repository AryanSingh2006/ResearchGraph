package com.researchgraph.memory;

import com.researchgraph.experiment.ErrorClass;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class MemoryDtos {

    private MemoryDtos() {
    }

    public record FixResponse(UUID id, ErrorClass errorClass, String errorSignature, String description,
                              Map<String, Object> fixSteps, int timesUsed, int timesSucceeded, Instant createdAt,
                              Instant updatedAt) {

        static FixResponse from(Fix fix) {
            return new FixResponse(fix.getId(), fix.getErrorClass(), fix.getErrorSignature(), fix.getDescription(),
                    fix.getFixSteps(), fix.getTimesUsed(), fix.getTimesSucceeded(), fix.getCreatedAt(),
                    fix.getUpdatedAt());
        }
    }

    /** Only runs in workspaces you are a member of are listed. */
    public record FixUse(UUID runId, UUID experimentId, int attempt, String status, Instant createdAt) {
    }

    public record FixDetail(FixResponse fix, List<FixUse> usedIn) {
    }

    public record MemoryEntryResponse(UUID id, MemoryOutcome outcome, UUID runId, UUID fixId, UUID nodeId,
                                      UUID agentId, String summary, Instant createdAt) {

        static MemoryEntryResponse from(MemoryEntry entry) {
            return new MemoryEntryResponse(entry.getId(), entry.getOutcome(), entry.getRunId(), entry.getFixId(),
                    entry.getNodeId(), entry.getAgentId(), entry.getSummary(), entry.getCreatedAt());
        }
    }
}
