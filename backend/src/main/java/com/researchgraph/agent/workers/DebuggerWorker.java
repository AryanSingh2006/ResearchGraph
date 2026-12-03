package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.agent.TaskType;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ErrorClassifier;
import com.researchgraph.experiment.ErrorClassifier.Classification;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.experiment.FixPlaybook;
import com.researchgraph.experiment.FixPlaybook.Proposal;
import com.researchgraph.experiment.FixSteps;
import com.researchgraph.experiment.FixSteps.Applied;
import com.researchgraph.experiment.RunStatus;
import com.researchgraph.experiment.ScriptTemplates;
import com.researchgraph.experiment.ScriptTemplates.Template;
import com.researchgraph.experiment.runner.RunnerClient;
import com.researchgraph.experiment.runner.RunnerUnavailableException;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.llm.Prompts;
import com.researchgraph.memory.Fix;
import com.researchgraph.memory.FixRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Debugger: makes a retry for a failed run. The fix comes from, in this order: steps the person gave when
 * redirecting, the Fix Library, the fix playbook, or the language model (settings changes only). New fixes go into
 * the library. A retry whose script text was changed by a fix that never worked before waits for approval again.
 */
@Component
@RequiredArgsConstructor
public class DebuggerWorker implements AgentWorker {

    private final ExperimentWork work;
    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final FixRepository fixRepository;
    private final ScriptTemplates templates;
    private final RunnerClient runner;
    private final AgentTx tx;

    private record Chosen(String source, String description, List<Map<String, Object>> steps, Fix known) {
    }

    @Override
    public AgentRole role() {
        return AgentRole.DEBUGGER;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        ExperimentRun failed = work.run(action).orElse(null);
        if (failed == null) {
            return WorkResult.failedNoReward(payload("reason", "The run no longer exists"));
        }
        if (failed.getStatus() != RunStatus.FAILED || failed.getErrorClass() == null) {
            return WorkResult.failedNoReward(payload("reason", "Only a failed run with a known error can be fixed"));
        }
        if (failed.getAttempt() >= ExperimentRun.MAX_ATTEMPTS) {
            return WorkResult.failedNoReward(payload("reason", "No attempts left (" + ExperimentRun.MAX_ATTEMPTS + ")"));
        }
        Experiment experiment = experimentRepository.findById(failed.getExperimentId()).orElseThrow();
        Optional<Template> template = templates.find(experiment.getTemplate());
        Set<String> available;
        try {
            available = runner.packages().keySet();
        } catch (RunnerUnavailableException e) {
            return WorkResult.failedNoReward(payload("reason", e.getMessage(), "infrastructure", true));
        }

        Chosen chosen = choose(action, failed, template, available);
        if (chosen == null) {
            return WorkResult.failed(payload("runId", failed.getId(), "errorClass", failed.getErrorClass(),
                    "reason", "No fix found for " + failed.getErrorClass() + " (" + failed.getErrorSignature() + ")"));
        }
        Applied applied;
        try {
            applied = FixSteps.apply(chosen.steps(), failed, template, available, templates);
        } catch (ApiException e) {
            return WorkResult.failed(payload("runId", failed.getId(), "source", chosen.source(),
                    "steps", chosen.steps(), "reason", "The fix cannot be applied: " + e.getMessage()));
        }
        // a script edit that has not worked before is new code, so a person looks at it before it runs
        boolean waits = applied.changesScript() && (chosen.known() == null || chosen.known().getTimesSucceeded() == 0);
        return WorkResult.ok(tx.write(() -> retry(action, agent, failed.getId(), chosen, applied, waits)));
    }

    private Chosen choose(AgentAction action, ExperimentRun failed, Optional<Template> template, Set<String> available) {
        List<Map<String, Object>> given = steps(action.getPayload().get("steps"));
        if (!given.isEmpty()) {
            String instructions = String.valueOf(action.getPayload().getOrDefault("instructions", "Steps given by hand"));
            return new Chosen("person", instructions, given, null);
        }
        Fix known = fixRepository.findByErrorClassAndErrorSignature(failed.getErrorClass(), failed.getErrorSignature())
                .orElse(null);
        if (known != null) {
            return new Chosen("library", known.getDescription(), steps(known.getFixSteps().get("steps")), known);
        }
        Classification error = ErrorClassifier.fromStored(failed.getErrorClass(), failed.getErrorSignature(),
                failed.getErrorMessage());
        Optional<Proposal> playbook = FixPlaybook.propose(error, failed, template, available);
        if (playbook.isPresent()) {
            return new Chosen("playbook", playbook.get().description(), playbook.get().steps(), null);
        }
        return template.map(found -> fromModel(found, failed)).orElse(null);
    }

    private Chosen fromModel(Template template, ExperimentRun failed) {
        Map<String, Object> answer;
        try {
            answer = work.askJson(Prompts.DEBUGGER_SYSTEM, Prompts.debuggerFix(template.title(),
                    ExperimentWork.settingsText(template), String.valueOf(failed.getParams()),
                    failed.getErrorClass() + ": " + failed.getErrorMessage()));
        } catch (LlmUnavailableException e) {
            return null;
        }
        if (!(answer.get("settings") instanceof Map<?, ?> settings) || settings.isEmpty()) {
            return null;
        }
        List<Map<String, Object>> steps = new ArrayList<>();
        settings.forEach((name, value) -> {
            Number checked = template.param(String.valueOf(name)).map(spec -> spec.coerce(value)).orElse(null);
            if (checked != null && !checked.equals(failed.getParams().get(String.valueOf(name)))) {
                steps.add(FixSteps.setParam(String.valueOf(name), checked));
            }
        });
        if (steps.isEmpty()) {
            return null;
        }
        String description = answer.get("description") instanceof String text && !text.isBlank()
                ? TextMaths.cleanSentence(text, 300) : "Change settings: " + steps;
        return new Chosen("model", description, steps, null);
    }

    private Map<String, Object> retry(AgentAction action, Agent agent, UUID failedId, Chosen chosen, Applied applied,
                                      boolean waits) {
        ExperimentRun failed = runRepository.findById(failedId).orElseThrow();
        Fix fix = libraryEntry(failed, chosen, agent.getId());
        if (fix != null) {
            fix.setTimesUsed(fix.getTimesUsed() + 1);
            fixRepository.save(fix);
        }
        ExperimentRun next = new ExperimentRun();
        next.setExperimentId(failed.getExperimentId());
        next.setParentRunId(failed.getId());
        next.setAttempt(failed.getAttempt() + 1);
        next.setScript(applied.script());
        next.setParams(applied.params());
        next.setPackages(applied.packages());
        next.setFixId(fix == null ? null : fix.getId());
        runRepository.saveAndFlush(next);
        AgentAction runAction = work.followUp(action, TaskType.RUN_EXPERIMENT, payload(
                "experimentId", next.getExperimentId(), "runId", next.getId(), "fix", chosen.description(),
                "steps", chosen.steps(), "params", next.getParams(), "approvedVia", action.getId()), waits);
        next.setAgentActionId(runAction.getId());
        runRepository.save(next);
        work.publishRun(action.getWorkspaceId(), next);
        Map<String, Object> result = new LinkedHashMap<>(payload("runId", failed.getId(), "retryRunId", next.getId(),
                "source", chosen.source(), "description", chosen.description(), "steps", chosen.steps(),
                "retryWaitsForApproval", waits));
        result.put("fixId", fix == null ? null : fix.getId());
        return result;
    }

    /**
     * The library keeps one fix per error. A new fix is saved; a different fix for an error whose saved fix already
     * worked is used for this retry only, so the counters keep meaning "this exact fix".
     */
    private Fix libraryEntry(ExperimentRun failed, Chosen chosen, UUID agentId) {
        if (chosen.known() != null) {
            return fixRepository.findById(chosen.known().getId()).orElse(null);
        }
        Fix existing = fixRepository.findByErrorClassAndErrorSignature(failed.getErrorClass(), failed.getErrorSignature())
                .orElse(null);
        if (existing != null) {
            if (existing.getTimesSucceeded() > 0) {
                return null;
            }
            existing.setDescription(chosen.description());
            existing.setFixSteps(payload("steps", chosen.steps(), "source", chosen.source()));
            return existing;
        }
        Fix fix = new Fix();
        fix.setErrorClass(failed.getErrorClass());
        fix.setErrorSignature(failed.getErrorSignature());
        fix.setDescription(chosen.description());
        fix.setFixSteps(payload("steps", chosen.steps(), "source", chosen.source()));
        fix.setFirstRunId(failed.getId());
        fix.setCreatedByAgent(agentId);
        return fixRepository.save(fix);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> steps(Object value) {
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        List<Map<String, Object>> steps = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> map) {
                steps.add((Map<String, Object>) map);
            }
        }
        return steps;
    }
}
