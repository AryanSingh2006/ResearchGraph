package com.researchgraph.agent;

import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Retire, merge and spawn decisions. No database access, so every rule can be unit tested. */
public final class AgentRules {

    public enum Verdict { KEEP, RETIRE, MERGE }

    public record Decision(Verdict verdict, UUID mergeInto) {

        static final Decision KEEP = new Decision(Verdict.KEEP, null);
    }

    private AgentRules() {
    }

    /** Can take new work of this type right now. */
    public static boolean canTake(Agent agent, TaskType type) {
        return agent.getState() != AgentState.RETIRED && agent.getState() != AgentState.PAUSED && handles(agent, type);
    }

    /** Is able to do this type at all (paused agents still count, retired ones do not). */
    public static boolean canDo(Agent agent, TaskType type) {
        return agent.getState() != AgentState.RETIRED && handles(agent, type);
    }

    static boolean handles(Agent agent, TaskType type) {
        return agent.getRole() == type.getRole()
                && (agent.getSpecialty() == null || agent.getSpecialty().equals(type.name()));
    }

    /**
     * Called after a reward for one task type.
     * Weak = score below the threshold after enough rated actions. A weak agent is
     * merged into the strongest active agent with the same role and strategy (e.g. a specialist and its base),
     * else retired if another active agent can do the task, else kept so the task type never has nobody.
     *
     * @param others      the other agents of the workspace
     * @param otherScores those agents' scores for this task type
     */
    public static Decision afterReward(Agent agent, TaskType type, double score, int ratedCount,
                                       Collection<Agent> others, Map<UUID, Double> otherScores,
                                       AgentProperties properties) {
        if (agent.getState() == AgentState.RETIRED
                || score >= properties.retireBelow()
                || ratedCount < properties.minRatedActions()) {
            return Decision.KEEP;
        }
        List<Agent> capable = others.stream()
                .filter(other -> !other.getId().equals(agent.getId()) && canDo(other, type))
                .toList();
        return capable.stream()
                .filter(other -> other.getStrategy().equals(agent.getStrategy()))
                .max(Comparator.comparingDouble(other -> otherScores.getOrDefault(other.getId(), Agent.START_SCORE)))
                .map(target -> new Decision(Verdict.MERGE, target.getId()))
                .orElse(capable.isEmpty() ? Decision.KEEP : new Decision(Verdict.RETIRE, null));
    }

    /** A task type asked for often enough gets its own specialist, once. */
    public static boolean shouldSpawn(TaskType type, long requestsOfType, Collection<Agent> agents,
                                      AgentProperties properties) {
        return requestsOfType >= properties.spawnAfter()
                && agents.stream().noneMatch(agent -> agent.getState() != AgentState.RETIRED
                && type.name().equals(agent.getSpecialty()));
    }
}
