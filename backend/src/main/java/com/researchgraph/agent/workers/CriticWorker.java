package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.agent.workers.MetricComparison.Result;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.experiment.RunStatus;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.llm.Prompts;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Critic: compares the paper's reported numbers with ours. The comparison and verdict are plain maths
 * (MetricComparison); the LLM only adds a short explanation of the likely causes. Input is either an experiment
 * (its reported metrics vs its latest successful run) or "reported" and "obtained" maps in the task payload.
 */
@Component
@RequiredArgsConstructor
public class CriticWorker implements AgentWorker {

    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final NodeRepository nodeRepository;
    private final LlmClient llm;
    private final WorkerProperties properties;

    @Override
    public AgentRole role() {
        return AgentRole.CRITIC;
    }

    @Override
    @SuppressWarnings("unchecked")
    public WorkResult work(AgentAction action, Agent agent) {
        Map<String, Object> payload = action.getPayload();
        Map<String, Object> reported;
        Map<String, Object> obtained;
        String context;
        Map<String, Object> source = new LinkedHashMap<>();
        if (payload.get("experimentId") != null) {
            UUID experimentId = UUID.fromString(payload.get("experimentId").toString());
            Experiment experiment = experimentRepository.findById(experimentId)
                    .filter(found -> found.getWorkspaceId().equals(action.getWorkspaceId()))
                    .orElse(null);
            if (experiment == null) {
                return WorkResult.failedNoReward(payload("reason", "The experiment no longer exists"));
            }
            List<ExperimentRun> runs = runRepository.findByExperimentIdOrderByCreatedAtAsc(experimentId).stream()
                    .filter(run -> run.getStatus() == RunStatus.SUCCEEDED && run.getMetrics() != null)
                    .toList();
            if (runs.isEmpty()) {
                return WorkResult.failedNoReward(payload("reason", "The experiment has no successful run yet"));
            }
            ExperimentRun latest = runs.get(runs.size() - 1);
            reported = experiment.getReportedMetrics();
            obtained = latest.getMetrics();
            context = describe(experiment, latest);
            source.put("experimentId", experimentId);
            source.put("runId", latest.getId());
        } else {
            reported = (Map<String, Object>) payload.get("reported");
            obtained = (Map<String, Object>) payload.get("obtained");
            context = String.valueOf(payload.getOrDefault("context", "not given"));
        }

        Result comparison = MetricComparison.compare(reported, obtained, properties.criticTolerance());
        Map<String, Object> result = new LinkedHashMap<>(source);
        result.putAll(comparison.toMap());
        if (!comparison.comparable()) {
            result.put("reason", "No metric appears in both the paper's numbers and ours");
            return WorkResult.failedNoReward(result);
        }
        try {
            result.put("explanation", TextMaths.cleanSentence(llm.generate(Prompts.CRITIC_SYSTEM,
                    Prompts.criticExplanation(context, comparison.table(), comparison.verdict().name()), 250), 1500));
        } catch (LlmUnavailableException e) {
            // the numbers and verdict stand on their own
            result.put("explanation", null);
            result.put("note", "The language model was not available, so there is no explanation");
        }
        result.put("tolerance", properties.criticTolerance());
        return WorkResult.ok(result);
    }

    private String describe(Experiment experiment, ExperimentRun run) {
        StringBuilder text = new StringBuilder(experiment.getTitle());
        if (experiment.getQuestion() != null) {
            text.append(". Question: ").append(experiment.getQuestion());
        }
        text.append(". Paper settings: ").append(experiment.getParams());
        text.append(". Our run settings: ").append(run.getParams());
        if (experiment.getSourceNodeId() != null) {
            nodeRepository.findById(experiment.getSourceNodeId())
                    .filter(node -> node.getSummary() != null)
                    .ifPresent(node -> text.append(". Paper summary: ").append(node.getSummary()));
        }
        return text.toString();
    }
}
