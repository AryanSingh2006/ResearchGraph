package com.researchgraph.agent;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.random.RandomGenerator;

/** Chooses which capable agent gets a task. Pure function so it is easy to test. */
public final class AgentPicker {

    /** One capable agent, with its score for the task type being assigned. */
    public record Candidate(UUID agentId, double taskScore, long openActions, Instant createdAt) {
    }

    static final Comparator<Candidate> BEST_FIRST = Comparator
            .comparingDouble(Candidate::taskScore).reversed()
            .thenComparingLong(Candidate::openActions)
            .thenComparing(Candidate::createdAt);

    private AgentPicker() {
    }

    /**
     * Highest score for this task type wins; ties go to the agent with fewer open actions, then the oldest.
     * With probability exploreRate a random candidate is picked instead, so weaker agents still get rated.
     */
    public static Optional<UUID> pick(List<Candidate> candidates, double exploreRate, RandomGenerator random) {
        if (candidates.isEmpty()) {
            return Optional.empty();
        }
        if (exploreRate > 0 && candidates.size() > 1 && random.nextDouble() < exploreRate) {
            return Optional.of(candidates.get(random.nextInt(candidates.size())).agentId());
        }
        return candidates.stream().min(BEST_FIRST).map(Candidate::agentId);
    }
}
