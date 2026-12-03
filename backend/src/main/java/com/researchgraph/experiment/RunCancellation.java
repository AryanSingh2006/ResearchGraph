package com.researchgraph.experiment;

import com.researchgraph.agent.ActionRejectedEvent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.TaskType;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** A run whose approval was rejected will never start, so it is marked CANCELLED. */
@Component
@RequiredArgsConstructor
public class RunCancellation {

    private final ExperimentRunRepository runRepository;

    @EventListener
    public void onRejected(ActionRejectedEvent event) {
        AgentAction action = event.action();
        if (action.getTaskType() != TaskType.RUN_EXPERIMENT || action.getPayload().get("runId") == null) {
            return;
        }
        UUID runId = UUID.fromString(action.getPayload().get("runId").toString());
        runRepository.findById(runId).filter(run -> run.getStatus() == RunStatus.QUEUED).ifPresent(run -> {
            run.setStatus(RunStatus.CANCELLED);
            run.setFinishedAt(Instant.now());
            run.setErrorMessage("The run was rejected");
            runRepository.save(run);
        });
    }
}
