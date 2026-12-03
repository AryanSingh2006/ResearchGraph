package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.ActionResponse;
import com.researchgraph.agent.AgentDtos.RedirectRequest;
import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The action log and the approval queue. Risky actions wait in WAITING_APPROVAL until a person approves
 * (it runs), rejects (reward 0.0) or redirects it (the plan is changed and waits again).
 */
@Service
@RequiredArgsConstructor
public class ApprovalService {

    private final AgentActionRepository actionRepository;
    private final AgentRepository agentRepository;
    private final AgentRegistry registry;
    private final AgentRunner runner;
    private final RewardService rewardService;
    private final ApplicationEventPublisher events;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<ActionResponse> list(UUID workspaceId, ActionStatus status, int limit) {
        PageRequest page = PageRequest.of(0, limit);
        List<AgentAction> actions = status == null
                ? actionRepository.findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, page)
                : actionRepository.findByWorkspaceIdAndStatusOrderByCreatedAtDesc(workspaceId, status, page);
        Map<UUID, String> names = agentRepository.findByWorkspaceId(workspaceId).stream()
                .collect(Collectors.toMap(Agent::getId, Agent::getName));
        return actions.stream().map(action -> ActionResponse.from(action, names.get(action.getAgentId()))).toList();
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public ActionResponse get(UUID workspaceId, UUID actionId) {
        return toResponse(find(workspaceId, actionId));
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ActionResponse approve(UUID workspaceId, UUID actionId) {
        AgentAction action = waiting(workspaceId, actionId);
        decide(action, ActionStatus.QUEUED);
        runner.dispatchAfterCommit(action.getId());
        return toResponse(action);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ActionResponse reject(UUID workspaceId, UUID actionId) {
        AgentAction action = waiting(workspaceId, actionId);
        action.setReward(Scoring.REJECTED);
        action.setFinishedAt(Instant.now());
        decide(action, ActionStatus.REJECTED);
        rewardService.reward(action.getAgentId(), action.getTaskType(), Scoring.REJECTED);
        events.publishEvent(new ActionRejectedEvent(action));
        return toResponse(action);
    }

    /** The person changes the plan; it stays in the queue and a later success earns 0.6 instead of 1.0. */
    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public ActionResponse redirect(UUID workspaceId, UUID actionId, RedirectRequest request) {
        AgentAction action = waiting(workspaceId, actionId);
        Map<String, Object> payload = new HashMap<>(action.getPayload());
        if (request.payload() != null) {
            payload.putAll(request.payload());
        }
        payload.put("instructions", request.instructions().trim());
        action.setPayload(payload);
        action.setRedirected(true);
        action.setDecidedBy(CurrentUser.id());
        action.setDecidedAt(Instant.now());
        actionRepository.saveAndFlush(action);
        registry.publishAction(action);
        return toResponse(action);
    }

    private void decide(AgentAction action, ActionStatus status) {
        action.setStatus(status);
        action.setDecidedBy(CurrentUser.id());
        action.setDecidedAt(Instant.now());
        actionRepository.saveAndFlush(action);
        registry.publishAction(action);
    }

    private AgentAction waiting(UUID workspaceId, UUID actionId) {
        AgentAction action = find(workspaceId, actionId);
        if (action.getStatus() != ActionStatus.WAITING_APPROVAL) {
            throw ApiException.conflict("Only actions waiting for approval can be decided; this one is "
                    + action.getStatus());
        }
        return action;
    }

    private AgentAction find(UUID workspaceId, UUID actionId) {
        return actionRepository.findByIdAndWorkspaceId(actionId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Action not found"));
    }

    private ActionResponse toResponse(AgentAction action) {
        return ActionResponse.from(action,
                agentRepository.findById(action.getAgentId()).map(Agent::getName).orElse(null));
    }
}
