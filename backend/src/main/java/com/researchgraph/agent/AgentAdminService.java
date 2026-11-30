package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.AgentResponse;
import com.researchgraph.common.ApiException;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The agent panel: list the team, and pause / resume / retire / restore an agent by hand. */
@Service
@RequiredArgsConstructor
public class AgentAdminService {

    private final AgentRepository agentRepository;
    private final AgentActionRepository actionRepository;
    private final AgentRegistry registry;
    private final AgentRunner runner;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional
    public List<AgentResponse> list(UUID workspaceId) {
        registry.ensureTeam(workspaceId);
        return agentRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Agent::getRole).thenComparing(Agent::getCreatedAt))
                .map(registry::toResponse)
                .toList();
    }

    /** New work waits; a running action finishes first, then the agent stays PAUSED. */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public AgentResponse pause(UUID workspaceId, UUID agentId) {
        Agent agent = find(workspaceId, agentId);
        if (agent.getState() == AgentState.RETIRED) {
            throw ApiException.conflict("A retired agent cannot be paused; restore it first");
        }
        return save(agent, AgentState.PAUSED);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public AgentResponse resume(UUID workspaceId, UUID agentId) {
        Agent agent = find(workspaceId, agentId);
        if (agent.getState() != AgentState.PAUSED) {
            throw ApiException.conflict("Only a paused agent can be resumed; this one is " + agent.getState());
        }
        boolean stillRunning = !actionRepository.findByAgentIdAndStatus(agentId, ActionStatus.RUNNING).isEmpty();
        AgentResponse response = save(agent, stillRunning ? AgentState.RUNNING : AgentState.IDLE);
        actionRepository.findByAgentIdAndStatus(agentId, ActionStatus.QUEUED)
                .forEach(action -> runner.dispatchAfterCommit(action.getId()));
        return response;
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public AgentResponse retire(UUID workspaceId, UUID agentId) {
        Agent agent = find(workspaceId, agentId);
        if (agent.getState() == AgentState.RETIRED) {
            throw ApiException.conflict("This agent is already retired");
        }
        return save(agent, AgentState.RETIRED);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public AgentResponse restore(UUID workspaceId, UUID agentId) {
        Agent agent = find(workspaceId, agentId);
        if (agent.getState() != AgentState.RETIRED) {
            throw ApiException.conflict("Only a retired agent can be restored; this one is " + agent.getState());
        }
        agent.setMergedInto(null);
        return save(agent, AgentState.IDLE);
    }

    private AgentResponse save(Agent agent, AgentState state) {
        agent.setState(state);
        agentRepository.saveAndFlush(agent);
        registry.publish(agent);
        return registry.toResponse(agent);
    }

    private Agent find(UUID workspaceId, UUID agentId) {
        return agentRepository.findByIdAndWorkspaceId(agentId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Agent not found"));
    }
}
