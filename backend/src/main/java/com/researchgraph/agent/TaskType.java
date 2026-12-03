package com.researchgraph.agent;

import java.util.Arrays;
import java.util.List;
import lombok.Getter;
import lombok.RequiredArgsConstructor;

/**
 * Every job the Controller can hand out, which role does it, and whether a person must approve it first.
 * Planning and setting up only write the plan; running it is what needs approval (see ARCHITECTURE.md 4.5).
 */
@Getter
@RequiredArgsConstructor
public enum TaskType {
    SUMMARISE(AgentRole.READER, false, true),
    FIND_SOURCES(AgentRole.SCOUT, false, false),
    CLUSTER(AgentRole.LIBRARIAN, false, false),
    SUGGEST_LINKS(AgentRole.LINKER, false, false),
    PLAN_EXPERIMENT(AgentRole.PLANNER, false, false),
    SETUP_ENV(AgentRole.ENV_SETUP, false, false),
    RUN_EXPERIMENT(AgentRole.RUNNER, true, false),
    FIX_ERROR(AgentRole.DEBUGGER, true, false),
    COMPARE_RESULTS(AgentRole.CRITIC, false, false);

    private final AgentRole role;
    private final boolean needsApproval;
    private final boolean needsNodes;

    public static List<TaskType> forRole(AgentRole role) {
        return Arrays.stream(values()).filter(type -> type.role == role).toList();
    }
}
