package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.agent.TaskType;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.experiment.runner.RunnerClient;
import com.researchgraph.experiment.runner.RunnerUnavailableException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * EnvSetup: checks that every package the plan needs is on the runner's allowlist, then creates the first run and
 * puts it in the approval queue with the script, settings and packages, so approving it is approving the plan.
 */
@Component
@RequiredArgsConstructor
public class EnvSetupWorker implements AgentWorker {

    private final ExperimentWork work;
    private final ExperimentRunRepository runRepository;
    private final RunnerClient runner;
    private final AgentTx tx;

    @Override
    public AgentRole role() {
        return AgentRole.ENV_SETUP;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        Experiment experiment = work.experiment(action).orElse(null);
        if (experiment == null) {
            return WorkResult.failedNoReward(payload("reason", "The experiment no longer exists"));
        }
        if (experiment.getScript() == null) {
            return WorkResult.failedNoReward(payload("reason", "The experiment has no plan yet; plan it first"));
        }
        Map<String, String> available;
        try {
            available = runner.packages();
        } catch (RunnerUnavailableException e) {
            return WorkResult.failedNoReward(payload("reason", e.getMessage(), "infrastructure", true));
        }
        List<String> notAllowed = experiment.getPackages().stream().filter(name -> !available.containsKey(name)).toList();
        if (!notAllowed.isEmpty()) {
            return WorkResult.failedNoReward(payload("reason",
                    "Not on the runner's allowlist: " + String.join(", ", notAllowed), "notAllowed", notAllowed));
        }
        Map<String, String> versions = new LinkedHashMap<>();
        experiment.getPackages().forEach(name -> versions.put(name, available.get(name)));

        ExperimentRun run = tx.write(() -> {
            ExperimentRun fresh = new ExperimentRun();
            fresh.setExperimentId(experiment.getId());
            fresh.setScript(experiment.getScript());
            fresh.setParams(new LinkedHashMap<>(experiment.getParams()));
            fresh.setPackages(experiment.getPackages());
            runRepository.saveAndFlush(fresh);
            AgentAction runAction = work.followUp(action, TaskType.RUN_EXPERIMENT, payload(
                    "experimentId", experiment.getId(), "runId", fresh.getId(), "plan", experiment.getPlan(),
                    "params", fresh.getParams(), "packages", versions, "script", fresh.getScript()), true);
            fresh.setAgentActionId(runAction.getId());
            runRepository.save(fresh);
            work.publishRun(action.getWorkspaceId(), fresh);
            return fresh;
        });
        return WorkResult.ok(payload("experimentId", experiment.getId(), "runId", run.getId(),
                "packages", versions, "runActionId", run.getAgentActionId()));
    }
}
