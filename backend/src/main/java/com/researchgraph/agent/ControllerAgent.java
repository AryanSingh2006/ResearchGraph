package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.ActionResponse;
import com.researchgraph.agent.AgentDtos.TaskRequest;
import com.researchgraph.agent.AgentPicker.Candidate;
import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.graph.GraphLookup;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The Controller: takes a task, picks the agent with the best score for that task type, creates the action
 * (waiting for approval when the task is risky) and starts it. Also spawns specialists for busy task types.
 * It is plain code, not an LLM, so every decision is predictable and testable.
 */
@Service
@RequiredArgsConstructor
public class ControllerAgent {

    private final AgentRepository agentRepository;
    private final AgentTaskScoreRepository scoreRepository;
    private final AgentActionRepository actionRepository;
    private final AgentRegistry registry;
    private final AgentRunner runner;
    private final GraphLookup graphLookup;
    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final AgentProperties properties;
    private final RandomGenerator random = new Random();

    private static final Set<TaskType> ONE_AT_A_TIME =
            EnumSet.of(TaskType.SUMMARISE, TaskType.FIND_SOURCES, TaskType.CLUSTER, TaskType.SUGGEST_LINKS);

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ActionResponse submit(UUID workspaceId, TaskRequest request) {
        registry.ensureTeam(workspaceId);
        TaskType type = request.taskType();
        List<UUID> nodeIds = request.nodeIds() == null ? List.of() : List.copyOf(new LinkedHashSet<>(request.nodeIds()));
        if (type.isNeedsNodes() && nodeIds.isEmpty()) {
            throw ApiException.badRequest(type + " needs at least one node in nodeIds");
        }
        nodeIds.forEach(nodeId -> graphLookup.node(workspaceId, nodeId));
        refuseOverlap(workspaceId, type, nodeIds);

        List<Agent> team = agentRepository.findByWorkspaceId(workspaceId);
        Agent agent = request.agentId() != null ? chosenByUser(team, request.agentId(), type) : pickBest(team, type);

        Map<String, Object> payload = new HashMap<>(request.payload() == null ? Map.of() : request.payload());
        if (!nodeIds.isEmpty()) {
            payload.put("nodeIds", nodeIds);
        }
        if (type == TaskType.COMPARE_RESULTS) {
            checkCriticInput(workspaceId, payload);
        }
        checkExperimentInput(workspaceId, type, payload);
        AgentAction action = create(workspaceId, agent, team, type, payload, type.isNeedsApproval(), CurrentUser.id(),
                nodeIds.size());
        return ActionResponse.from(action, agent.getName());
    }

    /**
     * Work an agent hands on by itself, such as Planner to EnvSetup to Runner. There is no permission check
     * because it continues a request that was checked; requestedBy stays the person who started the chain.
     * waitForApproval can only be false for steps already covered by an earlier approval (the caller decides).
     */
    @Transactional
    public AgentAction submitFollowUp(UUID workspaceId, TaskType type, Map<String, Object> payload,
                                      boolean waitForApproval, UUID requestedBy) {
        List<Agent> team = agentRepository.findByWorkspaceId(workspaceId);
        Agent agent = pickBest(team, type);
        return create(workspaceId, agent, team, type, new HashMap<>(payload), waitForApproval, requestedBy, 0);
    }

    private AgentAction create(UUID workspaceId, Agent agent, List<Agent> team, TaskType type,
                               Map<String, Object> payload, boolean waitForApproval, UUID requestedBy, int nodeCount) {
        AgentAction action = new AgentAction();
        action.setWorkspaceId(workspaceId);
        action.setAgentId(agent.getId());
        action.setTaskType(type);
        action.setNeedsApproval(waitForApproval);
        action.setStatus(waitForApproval ? ActionStatus.WAITING_APPROVAL : ActionStatus.QUEUED);
        action.setPayload(payload);
        action.setSummary(describe(agent, type, nodeCount));
        action.setRequestedBy(requestedBy);
        actionRepository.saveAndFlush(action);
        registry.publishAction(action);
        registry.publish(agent);
        if (action.getStatus() == ActionStatus.QUEUED) {
            runner.dispatchAfterCommit(action.getId());
        }
        spawnIfBusy(workspaceId, type, team);
        return action;
    }

    /**
     * A map task is refused while the same kind of task is still open for any of its nodes (an empty node list
     * means the whole map). Two Readers on one node would do the work twice and the slower one fails when it saves.
     */
    private void refuseOverlap(UUID workspaceId, TaskType type, List<UUID> nodeIds) {
        if (!ONE_AT_A_TIME.contains(type)) {
            return;
        }
        actionRepository.lockForTasks("tasks:" + workspaceId);
        for (AgentAction open : actionRepository.findByWorkspaceIdAndTaskTypeAndStatusIn(workspaceId, type,
                AgentRegistry.OPEN)) {
            List<UUID> busy = nodeIdsOf(open);
            if (busy.isEmpty() || nodeIds.isEmpty()) {
                throw ApiException.conflict("Already " + doing(type) + " "
                        + (busy.isEmpty() ? "the whole map" : "part of the map") + ". Wait until that task finishes.");
            }
            for (UUID nodeId : nodeIds) {
                if (busy.contains(nodeId)) {
                    throw ApiException.conflict("Already " + doing(type) + " \""
                            + graphLookup.node(workspaceId, nodeId).getTitle() + "\". Wait until that task finishes.");
                }
            }
        }
    }

    private static List<UUID> nodeIdsOf(AgentAction action) {
        if (!(action.getPayload().get("nodeIds") instanceof List<?> ids)) {
            return List.of();
        }
        return ids.stream().map(id -> UUID.fromString(String.valueOf(id))).toList();
    }

    private static String doing(TaskType type) {
        return switch (type) {
            case SUMMARISE -> "summarising";
            case FIND_SOURCES -> "finding sources for";
            case CLUSTER -> "grouping";
            case SUGGEST_LINKS -> "suggesting links for";
            default -> "working on";
        };
    }

    /** Experiment jobs work on an experiment (plan, set up) or on one run (run, fix) of this workspace. */
    private void checkExperimentInput(UUID workspaceId, TaskType type, Map<String, Object> payload) {
        switch (type) {
            case PLAN_EXPERIMENT, SETUP_ENV -> {
                UUID id = idIn(payload, "experimentId", type);
                experimentRepository.findById(id)
                        .filter(experiment -> experiment.getWorkspaceId().equals(workspaceId))
                        .orElseThrow(() -> ApiException.notFound("Experiment not found"));
            }
            case RUN_EXPERIMENT, FIX_ERROR -> {
                UUID id = idIn(payload, "runId", type);
                ExperimentRun run = runRepository.findById(id).orElseThrow(() -> ApiException.notFound("Run not found"));
                experimentRepository.findById(run.getExperimentId())
                        .filter(experiment -> experiment.getWorkspaceId().equals(workspaceId))
                        .orElseThrow(() -> ApiException.notFound("Run not found"));
                payload.put("experimentId", run.getExperimentId());
            }
            default -> {
            }
        }
    }

    private static UUID idIn(Map<String, Object> payload, String key, TaskType type) {
        Object value = payload.get(key);
        if (value == null) {
            throw ApiException.badRequest(type + " needs payload." + key);
        }
        try {
            return UUID.fromString(value.toString());
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest(key + " is not a valid id");
        }
    }

    /** The Critic needs something to compare: an experiment of this workspace, or both sets of numbers. */
    private void checkCriticInput(UUID workspaceId, Map<String, Object> payload) {
        Object experimentId = payload.get("experimentId");
        if (experimentId != null) {
            UUID id;
            try {
                id = UUID.fromString(experimentId.toString());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("experimentId is not a valid id");
            }
            experimentRepository.findById(id)
                    .filter(experiment -> experiment.getWorkspaceId().equals(workspaceId))
                    .orElseThrow(() -> ApiException.notFound("Experiment not found"));
        } else if (!(payload.get("reported") instanceof Map<?, ?>) || !(payload.get("obtained") instanceof Map<?, ?>)) {
            throw ApiException.badRequest(
                    "COMPARE_RESULTS needs payload.experimentId, or payload.reported and payload.obtained metrics");
        }
    }

    private Agent chosenByUser(List<Agent> team, UUID agentId, TaskType type) {
        Agent agent = team.stream().filter(a -> a.getId().equals(agentId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("Agent not found"));
        if (!AgentRules.canTake(agent, type)) {
            throw ApiException.conflict(agent.getName() + " cannot take " + type + " now (" + agent.getState() + ")");
        }
        return agent;
    }

    private Agent pickBest(List<Agent> team, TaskType type) {
        List<Agent> capable = team.stream().filter(agent -> AgentRules.canTake(agent, type)).toList();
        if (capable.isEmpty()) {
            boolean paused = team.stream().anyMatch(agent -> AgentRules.canDo(agent, type));
            throw ApiException.conflict(paused
                    ? "Every agent that can do " + type + " is paused"
                    : "No active agent can do " + type);
        }
        Map<UUID, Double> scores = scoresFor(capable, type);
        Map<UUID, Long> open = actionRepository.countByAgent(capable.get(0).getWorkspaceId(), AgentRegistry.OPEN)
                .stream().collect(Collectors.toMap(row -> (UUID) row[0], row -> (Long) row[1]));
        List<Candidate> candidates = capable.stream()
                .map(agent -> new Candidate(agent.getId(), scores.getOrDefault(agent.getId(), Agent.START_SCORE),
                        open.getOrDefault(agent.getId(), 0L), agent.getCreatedAt()))
                .toList();
        UUID chosen = AgentPicker.pick(candidates, properties.exploreRate(), random).orElseThrow();
        return capable.stream().filter(agent -> agent.getId().equals(chosen)).findFirst().orElseThrow();
    }

    /** Busy task type: once requested often enough, the best agent for it gets a specialist copy. */
    private void spawnIfBusy(UUID workspaceId, TaskType type, List<Agent> team) {
        long requests = actionRepository.countByWorkspaceIdAndTaskType(workspaceId, type);
        if (!AgentRules.shouldSpawn(type, requests, team, properties)) {
            return;
        }
        List<Agent> capable = team.stream().filter(agent -> AgentRules.canDo(agent, type)).toList();
        if (capable.isEmpty()) {
            return;
        }
        Map<UUID, Double> scores = scoresFor(capable, type);
        Agent best = capable.stream()
                .max(Comparator.comparingDouble(agent -> scores.getOrDefault(agent.getId(), Agent.START_SCORE)))
                .orElseThrow();
        registry.spawnSpecialist(best, type, scores.getOrDefault(best.getId(), Agent.START_SCORE));
    }

    private Map<UUID, Double> scoresFor(List<Agent> agents, TaskType type) {
        return scoreRepository.findByAgentIdInAndTaskType(agents.stream().map(Agent::getId).toList(), type).stream()
                .collect(Collectors.toMap(AgentTaskScore::getAgentId, AgentTaskScore::getScore));
    }

    private static String describe(Agent agent, TaskType type, int nodeCount) {
        String scope = nodeCount == 0 ? "the whole map" : nodeCount == 1 ? "1 node" : nodeCount + " nodes";
        String what = switch (type) {
            case SUMMARISE -> "summarise " + scope;
            case FIND_SOURCES -> "find related papers and datasets for " + scope;
            case CLUSTER -> "group " + scope + " into topics";
            case SUGGEST_LINKS -> "suggest links for " + scope;
            case PLAN_EXPERIMENT -> "plan an experiment";
            case SETUP_ENV -> "set up packages and data";
            case RUN_EXPERIMENT -> "run the experiment";
            case FIX_ERROR -> "fix the last error";
            case COMPARE_RESULTS -> "compare results with the paper";
        };
        return agent.getName() + ": " + what;
    }
}
