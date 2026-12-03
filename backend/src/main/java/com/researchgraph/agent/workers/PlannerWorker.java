package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.agent.TaskType;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.PackageNames;
import com.researchgraph.experiment.ScriptTemplates;
import com.researchgraph.experiment.ScriptTemplates.Template;
import com.researchgraph.experiment.runner.RunnerClient;
import com.researchgraph.experiment.runner.RunnerClient.CheckResult;
import com.researchgraph.experiment.runner.RunnerUnavailableException;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.llm.Prompts;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Planner: turns an experiment into a runnable plan. With a template, the model only maps the question to
 * settings (each value checked against the template); settings the user gave always win. With the user's own
 * script, the runner checks that it parses and lists its imports. Then EnvSetup takes over.
 */
@Component
@RequiredArgsConstructor
public class PlannerWorker implements AgentWorker {

    private final ExperimentWork work;
    private final ExperimentRepository experimentRepository;
    private final ScriptTemplates templates;
    private final RunnerClient runner;
    private final AgentTx tx;

    @Override
    public AgentRole role() {
        return AgentRole.PLANNER;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        Experiment experiment = work.experiment(action).orElse(null);
        if (experiment == null) {
            return WorkResult.failedNoReward(payload("reason", "The experiment no longer exists"));
        }
        String instructions = action.getPayload().get("instructions") instanceof String text ? text : null;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("experimentId", experiment.getId());

        String script;
        String templateName;
        Map<String, Object> params;
        List<String> packages;
        StringBuilder plan = new StringBuilder();
        if (experiment.getTemplate() == null && experiment.getScript() != null) {
            CheckResult check;
            Map<String, String> available;
            try {
                check = runner.check(experiment.getScript());
                available = runner.packages();
            } catch (RunnerUnavailableException e) {
                return WorkResult.failedNoReward(payload("reason", e.getMessage(), "infrastructure", true));
            }
            if (!check.ok()) {
                return WorkResult.failedNoReward(payload("reason", "The script does not parse: " + check.error()));
            }
            script = experiment.getScript();
            templateName = null;
            params = templates.resolveFree(experiment.getParams(), null);
            packages = PackageNames.needed(check.imports(), available.keySet());
            plan.append("Run your script as given.\n");
        } else {
            Template template;
            try {
                template = experiment.getTemplate() != null ? templates.get(experiment.getTemplate())
                        : templates.match(experiment.getTitle() + " " + nullToEmpty(experiment.getQuestion()));
            } catch (ApiException e) {
                return WorkResult.failedNoReward(payload("reason", e.getMessage()));
            }
            Map<String, Object> requested = new LinkedHashMap<>(fromModel(template, experiment, instructions, result));
            requested.putAll(experiment.getParams());
            try {
                params = templates.resolve(template, requested);
            } catch (ApiException e) {
                return WorkResult.failedNoReward(payload("reason", e.getMessage()));
            }
            script = template.script();
            templateName = template.name();
            packages = template.packages();
            plan.append("Use the template \"").append(template.title()).append("\": ")
                    .append(template.description()).append('\n');
        }
        plan.append("Settings: ").append(params).append('\n');
        plan.append("Packages: ").append(packages.isEmpty() ? "none beyond the standard library" : String.join(", ", packages))
                .append('\n');
        plan.append("The run waits for your approval, then the runner executes it with a time and memory limit.");

        UUID experimentId = experiment.getId();
        String finalScript = script;
        tx.run(() -> {
            Experiment fresh = experimentRepository.findById(experimentId).orElseThrow();
            fresh.setTemplate(templateName);
            fresh.setScript(finalScript);
            fresh.setParams(params);
            fresh.setPackages(packages);
            fresh.setPlan(plan.toString());
            experimentRepository.save(fresh);
            work.followUp(action, TaskType.SETUP_ENV, payload("experimentId", experimentId), false);
        });
        result.put("template", templateName);
        result.put("params", params);
        result.put("packages", packages);
        result.put("plan", plan.toString());
        return WorkResult.ok(result);
    }

    /** Settings the question (or the redirect instructions) asks for, each checked; anything doubtful is dropped. */
    private Map<String, Object> fromModel(Template template, Experiment experiment, String instructions,
                                          Map<String, Object> result) {
        String question = (nullToEmpty(experiment.getQuestion()) + " " + nullToEmpty(instructions)).strip();
        if (question.isEmpty()) {
            return Map.of();
        }
        Map<String, Object> answer;
        try {
            answer = work.askJson(Prompts.PLANNER_SYSTEM,
                    Prompts.plannerSettings(template.title(), ExperimentWork.settingsText(template), question));
        } catch (LlmUnavailableException e) {
            result.put("note", "The language model was not available, so the default settings are used");
            return Map.of();
        }
        Map<String, Object> accepted = new LinkedHashMap<>();
        answer.forEach((name, value) -> {
            Number checked = template.param(name).map(spec -> spec.coerce(value)).orElse(null);
            if (checked != null) {
                accepted.put(name, checked);
            }
        });
        if (!accepted.isEmpty()) {
            result.put("settingsFromQuestion", accepted);
        }
        return accepted;
    }

    private static String nullToEmpty(String text) {
        return text == null ? "" : text;
    }
}
