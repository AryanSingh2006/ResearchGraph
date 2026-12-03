package com.researchgraph.agent.workers;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.ControllerAgent;
import com.researchgraph.agent.TaskType;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.experiment.ScriptTemplates.Template;
import com.researchgraph.live.LiveFeed;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.workspace.WorkspaceRepository;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** What the Planner, EnvSetup, Runner and Debugger share: loading their input, handing work on, asking the model. */
@Component
@RequiredArgsConstructor
public class ExperimentWork {

    public static final String AUTO_APPLY_KNOWN_FIXES = "autoApplyKnownFixes";

    private static final Pattern JSON_OBJECT = Pattern.compile("\\{.*}", Pattern.DOTALL);

    private final ExperimentRepository experimentRepository;
    private final ExperimentRunRepository runRepository;
    private final WorkspaceRepository workspaceRepository;
    // the Controller needs the workers (through the registry), so it is looked up when used, not injected
    private final ObjectProvider<ControllerAgent> controller;
    private final LiveFeed liveFeed;
    private final LlmClient llm;
    private final ObjectMapper objectMapper;

    public Optional<Experiment> experiment(AgentAction action) {
        return id(action, "experimentId").flatMap(experimentRepository::findById)
                .filter(experiment -> experiment.getWorkspaceId().equals(action.getWorkspaceId()));
    }

    public Optional<ExperimentRun> run(AgentAction action) {
        return id(action, "runId").flatMap(runRepository::findById)
                .filter(run -> experimentRepository.findById(run.getExperimentId())
                        .map(experiment -> experiment.getWorkspaceId().equals(action.getWorkspaceId()))
                        .orElse(false));
    }

    /** Call inside the write transaction, so the next job starts only after this one's changes are committed. */
    public AgentAction followUp(AgentAction from, TaskType type, Map<String, Object> payload, boolean waitForApproval) {
        return controller.getObject().submitFollowUp(from.getWorkspaceId(), type, payload, waitForApproval,
                from.getRequestedBy());
    }

    public boolean autoApplyKnownFixes(UUID workspaceId) {
        return workspaceRepository.findById(workspaceId)
                .map(workspace -> Boolean.TRUE.equals(workspace.getSettings().get(AUTO_APPLY_KNOWN_FIXES)))
                .orElse(false);
    }

    public void publishRun(UUID workspaceId, ExperimentRun run) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("runId", run.getId());
        data.put("experimentId", run.getExperimentId());
        data.put("status", run.getStatus());
        data.put("attempt", run.getAttempt());
        data.put("errorClass", run.getErrorClass());
        liveFeed.publish(workspaceId, LiveFeed.RUNS, "RUN_UPDATED", data);
    }

    public void log(UUID workspaceId, UUID runId, String stream, String line) {
        liveFeed.runLog(workspaceId, runId, stream, line);
    }

    /** The model's answer as a JSON object; small models wrap it in text or code fences, so the object is cut out. */
    public Map<String, Object> askJson(String system, String prompt) {
        String answer = llm.generate(system, prompt, 200);
        Matcher object = JSON_OBJECT.matcher(answer);
        if (!object.find()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(object.group(), new TypeReference<LinkedHashMap<String, Object>>() {
            });
        } catch (Exception e) {
            return Map.of();
        }
    }

    public static String settingsText(Template template) {
        StringBuilder text = new StringBuilder();
        template.params().forEach(spec -> text.append("- ").append(spec.name()).append(", ")
                .append(spec.kind() == com.researchgraph.experiment.ScriptTemplates.Kind.INT
                        ? (int) spec.min() + " to " + (int) spec.max() : spec.min() + " to " + spec.max())
                .append(", default ").append(spec.defaultValue()).append(", ").append(spec.description()).append('\n'));
        return text.toString();
    }

    private static Optional<UUID> id(AgentAction action, String key) {
        Object value = action.getPayload().get(key);
        if (value == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(UUID.fromString(value.toString()));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
