package com.researchgraph.experiment;

import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentActionRepository;
import com.researchgraph.agent.AgentDtos.ActionResponse;
import com.researchgraph.agent.AgentDtos.TaskRequest;
import com.researchgraph.agent.ControllerAgent;
import com.researchgraph.agent.TaskType;
import com.researchgraph.agent.workers.WorkerProperties;
import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ExperimentDtos.ExperimentCreateRequest;
import com.researchgraph.experiment.ExperimentDtos.ExperimentResponse;
import com.researchgraph.experiment.ExperimentDtos.ExperimentSummary;
import com.researchgraph.experiment.ExperimentDtos.FixUse;
import com.researchgraph.experiment.ExperimentDtos.ParamResponse;
import com.researchgraph.experiment.ExperimentDtos.RunResponse;
import com.researchgraph.experiment.ExperimentDtos.RunStarted;
import com.researchgraph.experiment.ExperimentDtos.RunSummary;
import com.researchgraph.experiment.ExperimentDtos.Suggestion;
import com.researchgraph.experiment.ExperimentDtos.TemplateResponse;
import com.researchgraph.experiment.ScriptTemplates.Template;
import com.researchgraph.graph.GraphLookup;
import com.researchgraph.memory.Fix;
import com.researchgraph.memory.FixRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Experiments and their runs. Creating an experiment hands it to the Planner; the agents take it from there.
 * A run started here (again, or "what if" with other settings) waits for approval unless the same script already
 * ran after an approval; settings are always checked against the template.
 */
@Service
@RequiredArgsConstructor
public class ExperimentService {

    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final FixRepository fixRepository;
    private final AgentActionRepository actionRepository;
    private final ControllerAgent controller;
    private final ScriptTemplates templates;
    private final SuggestionService suggestions;
    private final GraphLookup graphLookup;
    private final WorkerProperties workerProperties;

    public List<TemplateResponse> templates() {
        return templates.all().stream().map(template -> new TemplateResponse(template.name(), template.title(),
                template.description(), template.packages(), template.params().stream()
                .map(spec -> new ParamResponse(spec.name(), spec.kind().name(), spec.min(), spec.max(),
                        spec.defaultValue(), spec.description()))
                .toList())).toList();
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<ExperimentSummary> list(UUID workspaceId) {
        List<Experiment> experiments = experimentRepository.findByWorkspaceIdOrderByCreatedAtDesc(workspaceId);
        Map<UUID, List<ExperimentRun>> runs = runRepository.findByExperimentIdInOrderByCreatedAtAsc(
                        experiments.stream().map(Experiment::getId).toList()).stream()
                .collect(Collectors.groupingBy(ExperimentRun::getExperimentId));
        return experiments.stream().map(experiment -> {
            List<ExperimentRun> own = runs.getOrDefault(experiment.getId(), List.of());
            return new ExperimentSummary(experiment.getId(), experiment.getTitle(), experiment.getQuestion(),
                    experiment.getTemplate(), experiment.getSourceNodeId(), own.size(),
                    own.isEmpty() ? null : own.get(own.size() - 1).getStatus(), experiment.getCreatedAt());
        }).toList();
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ExperimentResponse create(UUID workspaceId, ExperimentCreateRequest request) {
        if (request.template() != null && request.script() != null) {
            throw ApiException.badRequest("Give a template or your own script, not both");
        }
        if (request.sourceNodeId() != null) {
            graphLookup.node(workspaceId, request.sourceNodeId());
        }
        Experiment experiment = new Experiment();
        experiment.setWorkspaceId(workspaceId);
        experiment.setTitle(request.title().trim());
        experiment.setQuestion(blankToNull(request.question()));
        experiment.setSourceNodeId(request.sourceNodeId());
        experiment.setCreatedBy(CurrentUser.id());
        if (request.script() != null) {
            if (request.script().isBlank()) {
                throw ApiException.badRequest("The script is empty");
            }
            experiment.setScript(request.script());
            experiment.setParams(templates.resolveFree(Map.of(), request.params()));
        } else if (request.template() != null) {
            Template template = templates.get(request.template());
            experiment.setTemplate(template.name());
            // checked now so a typo fails here, not later in the Planner
            templates.resolve(template, request.params());
            experiment.setParams(request.params() == null ? new LinkedHashMap<>() : new LinkedHashMap<>(request.params()));
        } else {
            experiment.setParams(request.params() == null ? new LinkedHashMap<>() : new LinkedHashMap<>(request.params()));
        }
        experiment.setReportedMetrics(numbersOnly(request.reportedMetrics()));
        experimentRepository.saveAndFlush(experiment);
        ActionResponse plan = controller.submit(workspaceId, new TaskRequest(TaskType.PLAN_EXPERIMENT, null,
                Map.of("experimentId", experiment.getId()), null));
        return response(experiment, plan.id());
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public ExperimentResponse get(UUID workspaceId, UUID experimentId) {
        return response(find(workspaceId, experimentId), null);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public RunStarted startRun(UUID workspaceId, UUID experimentId, Map<String, Object> params) {
        Experiment experiment = find(workspaceId, experimentId);
        if (experiment.getScript() == null) {
            throw ApiException.conflict("The experiment has no plan yet; wait for the Planner");
        }
        return start(workspaceId, experiment, null, experiment.getScript(), experiment.getPackages(),
                checked(experiment, experiment.getParams(), params), null);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public RunStarted whatIf(UUID workspaceId, UUID experimentId, Map<String, Object> params, String note) {
        Experiment experiment = find(workspaceId, experimentId);
        List<ExperimentRun> runs = runRepository.findByExperimentIdOrderByCreatedAtAsc(experimentId);
        ExperimentRun base = null;
        for (ExperimentRun run : runs) {
            if (run.getStatus() == RunStatus.SUCCEEDED) {
                base = run;
            }
        }
        if (base == null) {
            throw ApiException.conflict("A \"what if\" needs a successful run to start from");
        }
        return start(workspaceId, experiment, base.getId(), base.getScript(), base.getPackages(),
                checked(experiment, base.getParams(), params), note);
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<Suggestion> suggestions(UUID workspaceId, UUID experimentId) {
        Experiment experiment = find(workspaceId, experimentId);
        return suggestions.suggest(experiment, runRepository.findByExperimentIdOrderByCreatedAtAsc(experimentId));
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public RunResponse run(UUID workspaceId, UUID runId) {
        ExperimentRun run = runRepository.findById(runId).orElseThrow(() -> ApiException.notFound("Run not found"));
        find(workspaceId, run.getExperimentId());
        List<ExperimentRun> runs = runRepository.findByExperimentIdOrderByCreatedAtAsc(run.getExperimentId());
        List<FixUse> fixes = ReproducibilityCard.fixChain(run, runs, this::fixDescription).stream()
                .map(use -> new FixUse((UUID) use.get("fixId"), (UUID) use.get("runId"), (String) use.get("description")))
                .toList();
        return new RunResponse(run.getId(), run.getExperimentId(), run.getAttempt(), run.getStatus(),
                run.getParentRunId(), run.getScript(), run.getPackages(), run.getParams(), run.getMetrics(),
                run.getEnvironment(), run.getLogs(), run.getErrorClass(), run.getErrorSignature(),
                run.getErrorMessage(), run.getResultNodeId(), run.getAgentActionId(), fixes, run.getCreatedAt(),
                run.getStartedAt(), run.getFinishedAt());
    }

    private RunStarted start(UUID workspaceId, Experiment experiment, UUID parentRunId, String script,
                             List<String> packages, Map<String, Object> params, String note) {
        Optional<UUID> approvedVia = earlierApproval(experiment.getId(), script);
        ExperimentRun run = new ExperimentRun();
        run.setExperimentId(experiment.getId());
        run.setParentRunId(parentRunId);
        run.setScript(script);
        run.setPackages(packages);
        run.setParams(params);
        runRepository.saveAndFlush(run);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("experimentId", experiment.getId());
        payload.put("runId", run.getId());
        payload.put("params", params);
        approvedVia.ifPresent(id -> payload.put("approvedVia", id));
        if (note != null && !note.isBlank()) {
            payload.put("whatIf", note.trim());
        }
        if (approvedVia.isEmpty()) {
            payload.put("script", script);
        }
        AgentAction action = controller.submitFollowUp(workspaceId, TaskType.RUN_EXPERIMENT, payload,
                approvedVia.isEmpty(), CurrentUser.id());
        run.setAgentActionId(action.getId());
        runRepository.save(run);
        return new RunStarted(run.getId(), action.getId(), approvedVia.isEmpty(), params);
    }

    /** The action that let this exact script run before, if any: then only the settings differ and no new approval is needed. */
    private Optional<UUID> earlierApproval(UUID experimentId, String script) {
        return runRepository.findByExperimentIdOrderByCreatedAtAsc(experimentId).stream()
                .filter(run -> run.getStartedAt() != null && run.getAgentActionId() != null
                        && script.equals(run.getScript()))
                .map(ExperimentRun::getAgentActionId)
                .findFirst();
    }

    private Map<String, Object> checked(Experiment experiment, Map<String, Object> base, Map<String, Object> changes) {
        Optional<Template> template = templates.find(experiment.getTemplate());
        if (template.isEmpty()) {
            return templates.resolveFree(base, changes);
        }
        Map<String, Object> merged = new LinkedHashMap<>(base);
        if (changes != null) {
            merged.putAll(changes);
        }
        return templates.resolve(template.get(), merged);
    }

    private ExperimentResponse response(Experiment experiment, UUID planActionId) {
        List<ExperimentRun> runs = runRepository.findByExperimentIdOrderByCreatedAtAsc(experiment.getId());
        Map<String, Object> card = ReproducibilityCard.build(experiment, runs, workerProperties.criticTolerance(),
                actionRepository.findLatestComparison(experiment.getWorkspaceId(), experiment.getId().toString()),
                this::fixDescription);
        return new ExperimentResponse(experiment.getId(), experiment.getWorkspaceId(), experiment.getTitle(),
                experiment.getQuestion(), experiment.getSourceNodeId(), experiment.getTemplate(), experiment.getPlan(),
                experiment.getScript(), experiment.getParams(), experiment.getPackages(),
                experiment.getReportedMetrics(), experiment.getCreatedBy(), experiment.getCreatedAt(),
                experiment.getUpdatedAt(), runs.stream().map(RunSummary::from).toList(), card, planActionId);
    }

    private String fixDescription(UUID fixId) {
        return fixRepository.findById(fixId).map(Fix::getDescription).orElse(null);
    }

    private Experiment find(UUID workspaceId, UUID experimentId) {
        return experimentRepository.findByIdAndWorkspaceId(experimentId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Experiment not found"));
    }

    private static Map<String, Object> numbersOnly(Map<String, Object> metrics) {
        Map<String, Object> numbers = new LinkedHashMap<>();
        if (metrics == null) {
            return numbers;
        }
        metrics.forEach((name, value) -> {
            if (!(value instanceof Number)) {
                throw ApiException.badRequest("Reported metric '" + name + "' must be a number");
            }
            numbers.put(name, value);
        });
        return numbers;
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text.trim();
    }
}
