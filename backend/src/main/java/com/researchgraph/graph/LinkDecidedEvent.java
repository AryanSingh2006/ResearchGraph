package com.researchgraph.graph;

import java.util.UUID;

/**
 * Published when a person accepts or rejects a suggested link. The agent module listens and rates the agent
 * that made the suggestion, so the map code does not need to know about agents.
 */
public record LinkDecidedEvent(UUID workspaceId, UUID edgeId, UUID suggestedByAgent, EdgeStatus decision) {
}
