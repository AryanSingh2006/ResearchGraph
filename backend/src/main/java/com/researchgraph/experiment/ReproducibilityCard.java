package com.researchgraph.experiment;

import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.workers.MetricComparison;
import com.researchgraph.agent.workers.MetricComparison.Result;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/**
 * Reported vs obtained, in one place: the paper's numbers against the latest successful run, the verdict (plain
 * maths, same as the Critic), the Critic's explanation, and everything needed to run it again: settings, seed,
 * python and package versions, how long it took and which fixes were needed on the way.
 */
public final class ReproducibilityCard {

    private ReproducibilityCard() {
    }

    public static Map<String, Object> build(Experiment experiment, List<ExperimentRun> runs, double tolerance,
                                            Optional<AgentAction> comparison, Function<UUID, String> fixDescription) {
        Map<String, Object> card = new LinkedHashMap<>();
        ExperimentRun latest = null;
        for (ExperimentRun run : runs) {
            if (run.getStatus() == RunStatus.SUCCEEDED) {
                latest = run;
            }
        }
        if (latest == null) {
            card.put("status", "NO_SUCCESSFUL_RUN");
            return card;
        }
        card.put("runId", latest.getId());
        card.put("attempt", latest.getAttempt());
        card.put("params", latest.getParams());
        card.put("seed", latest.getParams().get("seed"));
        card.put("environment", latest.getEnvironment());
        if (latest.getStartedAt() != null && latest.getFinishedAt() != null) {
            card.put("seconds", Duration.between(latest.getStartedAt(), latest.getFinishedAt()).toMillis() / 1000.0);
        }
        card.put("fixesUsed", fixChain(latest, runs, fixDescription));
        if (experiment.getReportedMetrics().isEmpty()) {
            card.put("status", "NO_REPORTED_METRICS");
            card.put("obtained", latest.getMetrics());
            return card;
        }
        Result result = MetricComparison.compare(experiment.getReportedMetrics(), latest.getMetrics(), tolerance);
        card.put("status", result.comparable() ? "COMPARED" : "NOTHING_TO_COMPARE");
        card.putAll(result.toMap());
        card.put("tolerance", tolerance);
        UUID latestId = latest.getId();
        comparison.ifPresent(action -> {
            Map<String, Object> critic = action.getResult();
            card.put("explanation", critic.get("explanation"));
            card.put("explanationRunId", critic.get("runId"));
            if (critic.get("runId") != null && !critic.get("runId").toString().equals(latestId.toString())) {
                card.put("explanationNote", "The explanation was written for an earlier run");
            }
        });
        return card;
    }

    /** Fixes on the way from the first attempt to this run, oldest first. */
    static List<Map<String, Object>> fixChain(ExperimentRun run, List<ExperimentRun> runs,
                                              Function<UUID, String> fixDescription) {
        Map<UUID, ExperimentRun> byId = new LinkedHashMap<>();
        runs.forEach(each -> byId.put(each.getId(), each));
        List<Map<String, Object>> chain = new ArrayList<>();
        ExperimentRun current = run;
        int guard = 0;
        while (current != null && guard++ < 50) {
            if (current.getFixId() != null) {
                Map<String, Object> use = new LinkedHashMap<>();
                use.put("fixId", current.getFixId());
                use.put("runId", current.getId());
                use.put("description", fixDescription.apply(current.getFixId()));
                chain.add(0, use);
            }
            current = current.getParentRunId() == null ? null : byId.get(current.getParentRunId());
        }
        return chain;
    }
}
