package com.researchgraph.agent;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class AgentDtos {

    private AgentDtos() {
    }

    /** agentId is optional: leave it out and the Controller picks the best agent for the task type. */
    public record TaskRequest(
            @NotNull TaskType taskType,
            @Size(max = 50) List<UUID> nodeIds,
            Map<String, Object> payload,
            UUID agentId) {
    }

    public record RedirectRequest(@NotBlank @Size(max = 2000) String instructions, Map<String, Object> payload) {
    }

    public record TaskScoreResponse(TaskType taskType, double score, int ratedCount) {

        static TaskScoreResponse from(AgentTaskScore score) {
            return new TaskScoreResponse(score.getTaskType(), score.getScore(), score.getRatedCount());
        }
    }

    public record AgentResponse(
            UUID id, String name, AgentRole role, String strategy, String specialty, AgentState state,
            double score, int ratedActions, UUID mergedInto, long openActions,
            List<TaskScoreResponse> taskScores, Instant createdAt) {

        static AgentResponse from(Agent agent, List<AgentTaskScore> scores, long openActions) {
            return new AgentResponse(agent.getId(), agent.getName(), agent.getRole(), agent.getStrategy(),
                    agent.getSpecialty(), agent.getState(), agent.getScore(), agent.getRatedActions(),
                    agent.getMergedInto(), openActions,
                    scores.stream().sorted(Comparator.comparing(AgentTaskScore::getTaskType))
                            .map(TaskScoreResponse::from).toList(),
                    agent.getCreatedAt());
        }
    }

    public record ActionResponse(
            UUID id, UUID agentId, String agentName, TaskType taskType, ActionStatus status,
            boolean needsApproval, boolean redirected, String summary, Map<String, Object> payload,
            Map<String, Object> result, Double reward, UUID requestedBy, UUID decidedBy, Instant decidedAt,
            Instant startedAt, Instant finishedAt, Instant createdAt) {

        static ActionResponse from(AgentAction action, String agentName) {
            return new ActionResponse(action.getId(), action.getAgentId(), agentName, action.getTaskType(),
                    action.getStatus(), action.isNeedsApproval(), action.isRedirected(), action.getSummary(),
                    action.getPayload(), action.getResult(), action.getReward(), action.getRequestedBy(),
                    action.getDecidedBy(), action.getDecidedAt(), action.getStartedAt(), action.getFinishedAt(),
                    action.getCreatedAt());
        }
    }
}
