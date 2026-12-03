package com.researchgraph.experiment;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ExperimentDtos {

    private ExperimentDtos() {
    }

    /** Either a template (or neither: the Planner picks one) or your own script, not both. */
    public record ExperimentCreateRequest(
            @NotBlank @Size(max = 300) String title,
            @Size(max = 4000) String question,
            UUID sourceNodeId,
            @Size(max = 64) String template,
            @Size(max = 100_000) String script,
            Map<String, Object> params,
            Map<String, Object> reportedMetrics) {
    }

    public record RunRequest(Map<String, Object> params) {
    }

    public record WhatIfRequest(@NotEmpty Map<String, Object> params, @Size(max = 1000) String note) {
    }

    public record ExperimentSummary(UUID id, String title, String question, String template, UUID sourceNodeId,
                                    int runs, RunStatus latestStatus, Instant createdAt) {
    }

    public record ExperimentResponse(
            UUID id, UUID workspaceId, String title, String question, UUID sourceNodeId, String template, String plan,
            String script, Map<String, Object> params, List<String> packages, Map<String, Object> reportedMetrics,
            UUID createdBy, Instant createdAt, Instant updatedAt, List<RunSummary> runs, Map<String, Object> card,
            UUID planActionId) {
    }

    public record RunSummary(
            UUID id, int attempt, RunStatus status, UUID parentRunId, UUID fixId, Map<String, Object> params,
            Map<String, Object> metrics, ErrorClass errorClass, String errorSignature, UUID agentActionId,
            UUID resultNodeId, Instant createdAt, Instant startedAt, Instant finishedAt) {

        public static RunSummary from(ExperimentRun run) {
            return new RunSummary(run.getId(), run.getAttempt(), run.getStatus(), run.getParentRunId(), run.getFixId(),
                    run.getParams(), run.getMetrics(), run.getErrorClass(), run.getErrorSignature(),
                    run.getAgentActionId(), run.getResultNodeId(), run.getCreatedAt(), run.getStartedAt(),
                    run.getFinishedAt());
        }
    }

    public record FixUse(UUID fixId, UUID runId, String description) {
    }

    public record RunResponse(
            UUID id, UUID experimentId, int attempt, RunStatus status, UUID parentRunId, String script,
            List<String> packages, Map<String, Object> params, Map<String, Object> metrics,
            Map<String, Object> environment, String logs, ErrorClass errorClass, String errorSignature,
            String errorMessage, UUID resultNodeId, UUID agentActionId, List<FixUse> fixesUsed, Instant createdAt,
            Instant startedAt, Instant finishedAt) {
    }

    /** A run that was just created: it either waits in the approval queue or has started. */
    public record RunStarted(UUID runId, UUID actionId, boolean waitsForApproval, Map<String, Object> params) {
    }

    public record Suggestion(String kind, Map<String, Object> changes, Map<String, Object> params, String reason) {
    }

    public record TemplateResponse(String name, String title, String description, List<String> packages,
                                   List<ParamResponse> params) {
    }

    public record ParamResponse(String name, String kind, double min, double max, Number defaultValue,
                                String description) {
    }
}
