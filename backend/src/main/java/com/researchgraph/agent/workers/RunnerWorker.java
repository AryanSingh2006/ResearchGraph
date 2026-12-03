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
import com.researchgraph.experiment.RunStatus;
import com.researchgraph.experiment.ScriptTemplates;
import com.researchgraph.experiment.runner.RunnerClient;
import com.researchgraph.experiment.runner.RunnerClient.RunOutcome;
import com.researchgraph.experiment.runner.RunnerClient.RunRequest;
import com.researchgraph.experiment.runner.RunnerProperties;
import com.researchgraph.experiment.runner.RunnerUnavailableException;
import com.researchgraph.graph.Edge;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.EdgeStatus;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.graph.NodeType;
import com.researchgraph.memory.Fix;
import com.researchgraph.memory.FixRepository;
import com.researchgraph.memory.MemoryOutcome;
import com.researchgraph.memory.MemoryRecorder;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Runner: sends one run to the runner service and streams its output to the live feed. A success becomes a RESULT
 * node linked to the paper, a memory entry, and a Critic job when the paper's numbers are known. A failure is
 * classified and handed to the Debugger while attempts are left; a fix that already worked skips the queue when
 * the workspace allows it.
 */
@Component
@RequiredArgsConstructor
public class RunnerWorker implements AgentWorker {

    public static final String RESULT_EDGE_TYPE = "PRODUCED";
    private static final int MAX_ERROR_MESSAGE = 2000;

    private final ExperimentWork work;
    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final FixRepository fixRepository;
    private final NodeRepository nodeRepository;
    private final EdgeRepository edgeRepository;
    private final MapEventService events;
    private final MemoryRecorder memory;
    private final ScriptTemplates templates;
    private final RunnerClient runner;
    private final RunnerProperties properties;
    private final AgentTx tx;

    @Override
    public AgentRole role() {
        return AgentRole.RUNNER;
    }

    @Override
    @SuppressWarnings("unchecked")
    public WorkResult work(AgentAction action, Agent agent) {
        ExperimentRun queued = work.run(action).orElse(null);
        if (queued == null) {
            return WorkResult.failedNoReward(payload("reason", "The run no longer exists"));
        }
        if (queued.getStatus() != RunStatus.QUEUED) {
            return WorkResult.failedNoReward(payload("reason", "The run is already " + queued.getStatus()));
        }
        Experiment experiment = experimentRepository.findById(queued.getExperimentId()).orElseThrow();
        UUID workspaceId = action.getWorkspaceId();
        UUID runId = queued.getId();

        // a redirect may change the settings before the run starts; they are checked like any other change
        Map<String, Object> redirected = action.isRedirected() && action.getPayload().get("params") instanceof Map<?, ?> p
                ? (Map<String, Object>) p : null;
        Map<String, Object> params;
        try {
            if (redirected == null) {
                params = queued.getParams();
            } else {
                Map<String, Object> merged = new LinkedHashMap<>(queued.getParams());
                merged.putAll(redirected);
                params = templates.find(experiment.getTemplate()).map(t -> templates.resolve(t, merged))
                        .orElseGet(() -> templates.resolveFree(queued.getParams(), redirected));
            }
        } catch (ApiException e) {
            return WorkResult.failedNoReward(payload("reason", e.getMessage()));
        }

        ExperimentRun run = tx.write(() -> {
            ExperimentRun fresh = runRepository.findById(runId).orElseThrow();
            fresh.setStatus(RunStatus.RUNNING);
            fresh.setParams(params);
            fresh.setStartedAt(Instant.now());
            fresh.setAgentActionId(action.getId());
            runRepository.save(fresh);
            work.publishRun(workspaceId, fresh);
            return fresh;
        });

        RunOutcome outcome;
        try {
            outcome = runner.run(new RunRequest(runId, run.getScript(), run.getParams(), run.getPackages(),
                            properties.runTimeoutSeconds(), properties.memoryMb()),
                    line -> work.log(workspaceId, runId, line.stream(), line.line()));
        } catch (RunnerUnavailableException e) {
            tx.run(() -> {
                ExperimentRun fresh = runRepository.findById(runId).orElseThrow();
                fresh.setStatus(RunStatus.FAILED);
                fresh.setErrorMessage(e.getMessage());
                fresh.setFinishedAt(Instant.now());
                runRepository.save(fresh);
                work.publishRun(workspaceId, fresh);
            });
            return WorkResult.failedNoReward(payload("runId", runId, "reason", e.getMessage(), "infrastructure", true));
        }
        if (outcome.succeeded()) {
            return WorkResult.ok(tx.write(() -> succeeded(action, agent, experiment, runId, outcome)));
        }
        Set<String> available = availablePackages();
        return WorkResult.failed(tx.write(() -> failed(action, agent, experiment, runId, outcome, available)));
    }

    private Map<String, Object> succeeded(AgentAction action, Agent agent, Experiment experiment, UUID runId,
                                          RunOutcome outcome) {
        UUID workspaceId = action.getWorkspaceId();
        ExperimentRun run = runRepository.findById(runId).orElseThrow();
        finish(run, outcome, RunStatus.SUCCEEDED);
        Node result = resultNode(workspaceId, agent.getId(), experiment, run);
        run.setResultNodeId(result.getId());
        runRepository.save(run);
        work.publishRun(workspaceId, run);

        memory.record(workspaceId, MemoryOutcome.SUCCESS, runId, run.getFixId(), result.getId(), agent.getId(),
                "Run " + run.getAttempt() + " of \"" + experiment.getTitle() + "\" succeeded: " + metricsText(run));
        Map<String, Object> answer = new LinkedHashMap<>(payload("runId", runId, "status", run.getStatus(),
                "metrics", run.getMetrics(), "resultNodeId", result.getId()));
        if (run.getFixId() != null) {
            Fix fix = fixRepository.findById(run.getFixId()).orElse(null);
            if (fix != null) {
                fix.setTimesSucceeded(fix.getTimesSucceeded() + 1);
                fixRepository.save(fix);
                memory.record(workspaceId, MemoryOutcome.FIX, runId, fix.getId(), result.getId(), agent.getId(),
                        "Fix worked for " + fix.getErrorClass() + " (" + fix.getErrorSignature() + "): "
                                + fix.getDescription());
                answer.put("fixWorked", fix.getId());
            }
        }
        if (!experiment.getReportedMetrics().isEmpty()) {
            AgentAction critic = work.followUp(action, TaskType.COMPARE_RESULTS,
                    payload("experimentId", experiment.getId()), false);
            answer.put("criticActionId", critic.getId());
        }
        return answer;
    }

    private Map<String, Object> failed(AgentAction action, Agent agent, Experiment experiment, UUID runId,
                                       RunOutcome outcome, Set<String> available) {
        UUID workspaceId = action.getWorkspaceId();
        ExperimentRun run = runRepository.findById(runId).orElseThrow();
        Classification error = ErrorClassifier.classify(outcome, properties.runTimeoutSeconds());
        finish(run, outcome, RunStatus.FAILED);
        run.setErrorClass(error.errorClass());
        run.setErrorSignature(error.signature());
        run.setErrorMessage(cut(error.message()));
        runRepository.save(run);
        work.publishRun(workspaceId, run);
        memory.record(workspaceId, MemoryOutcome.FAILURE, runId, run.getFixId(), null, agent.getId(),
                "Run " + run.getAttempt() + " of \"" + experiment.getTitle() + "\" failed with " + error.errorClass()
                        + ": " + error.signature());

        Map<String, Object> answer = new LinkedHashMap<>(payload("runId", runId, "status", run.getStatus(),
                "errorClass", error.errorClass(), "signature", error.signature(), "error", run.getErrorMessage()));
        if (run.getAttempt() >= ExperimentRun.MAX_ATTEMPTS) {
            answer.put("note", "No attempts left (" + ExperimentRun.MAX_ATTEMPTS + "), so no fix is tried");
            return answer;
        }
        Fix known = fixRepository.findByErrorClassAndErrorSignature(error.errorClass(), error.signature()).orElse(null);
        Map<String, Object> fixPayload = new LinkedHashMap<>(payload("experimentId", experiment.getId(), "runId", runId,
                "errorClass", error.errorClass(), "signature", error.signature(), "error", run.getErrorMessage()));
        boolean auto = false;
        if (known != null) {
            fixPayload.put("knownFixId", known.getId());
            fixPayload.put("proposal", payload("description", known.getDescription(),
                    "steps", known.getFixSteps().get("steps"), "timesUsed", known.getTimesUsed(),
                    "timesSucceeded", known.getTimesSucceeded()));
            auto = known.getTimesSucceeded() > 0 && work.autoApplyKnownFixes(workspaceId);
        } else {
            FixPlaybook.propose(error, run, templates.find(experiment.getTemplate()), available)
                    .ifPresent(proposal -> fixPayload.put("proposal",
                            payload("description", proposal.description(), "steps", proposal.steps())));
        }
        AgentAction fix = work.followUp(action, TaskType.FIX_ERROR, fixPayload, !auto);
        answer.put("fixActionId", fix.getId());
        answer.put("fixAppliedWithoutApproval", auto);
        return answer;
    }

    private Set<String> availablePackages() {
        try {
            return runner.packages().keySet();
        } catch (RunnerUnavailableException e) {
            return Set.of();
        }
    }

    private void finish(ExperimentRun run, RunOutcome outcome, RunStatus status) {
        run.setStatus(status);
        run.setMetrics(outcome.metrics());
        run.setEnvironment(outcome.environment());
        run.setLogs(outcome.log());
        run.setFinishedAt(Instant.now());
    }

    private Node resultNode(UUID workspaceId, UUID agentId, Experiment experiment, ExperimentRun run) {
        Node source = experiment.getSourceNodeId() == null ? null
                : nodeRepository.findByIdAndWorkspaceId(experiment.getSourceNodeId(), workspaceId).orElse(null);
        Node node = new Node();
        node.setWorkspaceId(workspaceId);
        node.setType(NodeType.RESULT);
        node.setTitle(cutTitle("Result: " + experiment.getTitle() + " (run " + run.getAttempt() + ")"));
        node.setContent("Settings: " + run.getParams() + "\nMetrics: " + metricsText(run));
        node.setMetadata(payload("experimentId", experiment.getId(), "runId", run.getId(),
                "metrics", run.getMetrics() == null ? Map.of() : run.getMetrics(), "params", run.getParams()));
        if (source != null) {
            node.setTopicId(source.getTopicId());
            node.setPosX(source.getPosX() + 240);
            node.setPosY(source.getPosY());
        }
        nodeRepository.save(node);
        events.recordByAgent(workspaceId, MapEventType.NODE_CREATED, node.getId(),
                payload("type", NodeType.RESULT, "title", node.getTitle(), "runId", run.getId()), agentId);
        if (source != null) {
            Edge edge = new Edge();
            edge.setWorkspaceId(workspaceId);
            edge.setSourceId(source.getId());
            edge.setTargetId(node.getId());
            edge.setType(RESULT_EDGE_TYPE);
            edge.setReason("Run " + run.getAttempt() + " of the experiment based on this source");
            edge.setStatus(EdgeStatus.ACCEPTED);
            edge.setCreatedByAgent(agentId);
            edgeRepository.save(edge);
            events.recordByAgent(workspaceId, MapEventType.EDGE_CREATED, edge.getId(), payload(
                    "sourceId", edge.getSourceId(), "targetId", edge.getTargetId(), "type", edge.getType(),
                    "status", EdgeStatus.ACCEPTED, "reason", edge.getReason()), agentId);
        }
        return node;
    }

    private static String metricsText(ExperimentRun run) {
        return run.getMetrics() == null || run.getMetrics().isEmpty() ? "no metrics written" : run.getMetrics().toString();
    }

    private static String cut(String text) {
        return text == null || text.length() <= MAX_ERROR_MESSAGE ? text : text.substring(0, MAX_ERROR_MESSAGE);
    }

    private static String cutTitle(String title) {
        return title.length() <= 300 ? title : title.substring(0, 300);
    }
}
