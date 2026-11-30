package com.researchgraph.agent;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AgentActionRepository extends JpaRepository<AgentAction, UUID> {

    List<AgentAction> findByWorkspaceIdAndStatusOrderByCreatedAtAsc(UUID workspaceId, ActionStatus status);

    List<AgentAction> findByAgentIdOrderByCreatedAtDesc(UUID agentId);
}
