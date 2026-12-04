package com.researchgraph.agent;

import java.util.UUID;

/** Published for every change of an agent action, so other modules (the Telegram bot) can react. */
public record ActionChangedEvent(UUID actionId, UUID workspaceId, ActionStatus status, TaskType taskType,
                                 String summary, String agentName) {
}
