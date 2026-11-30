package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.AgentResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Agents")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}/agents")
@RequiredArgsConstructor
public class AgentController {

    private final AgentAdminService adminService;

    @Operation(summary = "The agent team with state, scores per task type and open actions")
    @GetMapping
    public List<AgentResponse> list(@PathVariable UUID workspaceId) {
        return adminService.list(workspaceId);
    }

    @PostMapping("/{agentId}/pause")
    public AgentResponse pause(@PathVariable UUID workspaceId, @PathVariable UUID agentId) {
        return adminService.pause(workspaceId, agentId);
    }

    @Operation(summary = "Resume a paused agent; its queued actions start")
    @PostMapping("/{agentId}/resume")
    public AgentResponse resume(@PathVariable UUID workspaceId, @PathVariable UUID agentId) {
        return adminService.resume(workspaceId, agentId);
    }

    @PostMapping("/{agentId}/retire")
    public AgentResponse retire(@PathVariable UUID workspaceId, @PathVariable UUID agentId) {
        return adminService.retire(workspaceId, agentId);
    }

    @PostMapping("/{agentId}/restore")
    public AgentResponse restore(@PathVariable UUID workspaceId, @PathVariable UUID agentId) {
        return adminService.restore(workspaceId, agentId);
    }
}
