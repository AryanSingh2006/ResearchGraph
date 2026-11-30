package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentWorker;
import lombok.RequiredArgsConstructor;

/**
 * Stand-in for agents whose real version comes later (Scout, Librarian, Planner, EnvSetup, Runner, Debugger,
 * Critic). It does not touch the map; it reports what it would do. "simulateFailure": true in the task payload
 * makes it fail, so failure rewards and the retire rule can be shown before the real runner exists.
 */
@RequiredArgsConstructor
public class SimulatedWorker implements AgentWorker {

    private final AgentRole role;
    private final String plan;

    @Override
    public AgentRole role() {
        return role;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        if (Payloads.flag(action, "simulateFailure")) {
            return WorkResult.failed(payload("simulated", true,
                    "error", "Simulated failure (simulateFailure was set in the task payload)"));
        }
        return WorkResult.ok(payload("simulated", true, "message", plan,
                "instructions", action.getPayload().get("instructions")));
    }
}
