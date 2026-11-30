package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.ActionResponse;
import com.researchgraph.agent.AgentDtos.RedirectRequest;
import com.researchgraph.agent.AgentDtos.TaskRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Tasks and approvals")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}")
@RequiredArgsConstructor
public class ActionController {

    private final ControllerAgent controllerAgent;
    private final ApprovalService approvalService;

    @Operation(summary = "Give the Controller a task. Risky task types wait for approval; the rest start at once. "
            + "Follow progress on the live feed or GET /actions/{id}.")
    @PostMapping("/tasks")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public ActionResponse submit(@PathVariable UUID workspaceId, @Valid @RequestBody TaskRequest request) {
        return controllerAgent.submit(workspaceId, request);
    }

    @Operation(summary = "Action log, newest first. status=WAITING_APPROVAL gives the approval queue.")
    @GetMapping("/actions")
    public List<ActionResponse> list(@PathVariable UUID workspaceId,
                                     @RequestParam(required = false) ActionStatus status,
                                     @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return approvalService.list(workspaceId, status, limit);
    }

    @GetMapping("/actions/{actionId}")
    public ActionResponse get(@PathVariable UUID workspaceId, @PathVariable UUID actionId) {
        return approvalService.get(workspaceId, actionId);
    }

    @PostMapping("/actions/{actionId}/approve")
    public ActionResponse approve(@PathVariable UUID workspaceId, @PathVariable UUID actionId) {
        return approvalService.approve(workspaceId, actionId);
    }

    @PostMapping("/actions/{actionId}/reject")
    public ActionResponse reject(@PathVariable UUID workspaceId, @PathVariable UUID actionId) {
        return approvalService.reject(workspaceId, actionId);
    }

    @Operation(summary = "Change the plan before approving: adds instructions and payload changes; stays waiting")
    @PostMapping("/actions/{actionId}/redirect")
    public ActionResponse redirect(@PathVariable UUID workspaceId, @PathVariable UUID actionId,
                                   @Valid @RequestBody RedirectRequest request) {
        return approvalService.redirect(workspaceId, actionId, request);
    }
}
