package com.researchgraph.agent;

/** Sent inside the rejecting transaction, so other modules can tidy up (a rejected run is cancelled). */
public record ActionRejectedEvent(AgentAction action) {
}
