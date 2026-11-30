package com.researchgraph.agent;

import java.util.Map;

/**
 * How an agent does its job. One Spring bean per role + strategy; the Controller decides WHO gets a task,
 * the worker bean decides HOW it is done. work() runs on a virtual thread inside its own transaction and may
 * write to the map (through repositories plus MapEventService.recordByAgent).
 */
public interface AgentWorker {

    AgentRole role();

    default String strategy() {
        return Agent.DEFAULT_STRATEGY;
    }

    WorkResult work(AgentAction action, Agent agent);

    /**
     * rewardLater: the reward does not come from finishing but from what the user does with the result later
     * (the Linker is rated when its suggestions are accepted or rejected).
     */
    record WorkResult(boolean success, Map<String, Object> result, boolean rewardLater) {

        public static WorkResult ok(Map<String, Object> result) {
            return new WorkResult(true, result, false);
        }

        public static WorkResult failed(Map<String, Object> result) {
            return new WorkResult(false, result, false);
        }

        public static WorkResult okRewardLater(Map<String, Object> result) {
            return new WorkResult(true, result, true);
        }
    }
}
