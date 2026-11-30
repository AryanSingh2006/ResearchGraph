package com.researchgraph.agent;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AgentRepository extends JpaRepository<Agent, UUID> {

    List<Agent> findByWorkspaceId(UUID workspaceId);

    /** Candidates for a task, best score first. */
    List<Agent> findByWorkspaceIdAndRoleAndStateNotOrderByScoreDesc(UUID workspaceId, AgentRole role, AgentState state);
}
