package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentAction;
import java.util.List;
import java.util.UUID;

final class Payloads {

    private Payloads() {
    }

    /** nodeIds as stored in the action payload; after a database round trip they are strings. */
    static List<UUID> nodeIds(AgentAction action) {
        if (!(action.getPayload().get("nodeIds") instanceof List<?> ids)) {
            return List.of();
        }
        return ids.stream().map(id -> UUID.fromString(String.valueOf(id))).toList();
    }

    static boolean flag(AgentAction action, String key) {
        return Boolean.TRUE.equals(action.getPayload().get(key));
    }
}
