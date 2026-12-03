package com.researchgraph.workspace;

import com.researchgraph.agent.AgentRegistry;
import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceRequest;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceResponse;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceUpdateRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class WorkspaceService {

    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository memberRepository;
    private final WorkspaceAccess access;
    private final AgentRegistry agentRegistry;

    @Transactional(readOnly = true)
    public List<WorkspaceResponse> listMine() {
        UUID userId = CurrentUser.id();
        Map<UUID, WorkspaceRole> roles = memberRepository.findByUserId(userId).stream()
                .collect(Collectors.toMap(WorkspaceMember::getWorkspaceId, WorkspaceMember::getRole));
        return workspaceRepository.findAllForMember(userId).stream()
                .map(workspace -> WorkspaceResponse.from(workspace, roles.get(workspace.getId())))
                .toList();
    }

    /** The creator becomes the owner, both on the workspace row and as a member, and the agent team is seeded. */
    @Transactional
    public WorkspaceResponse create(WorkspaceRequest request) {
        UUID userId = CurrentUser.id();
        Workspace workspace = new Workspace();
        workspace.setOwnerId(userId);
        workspace.setName(request.name().trim());
        workspace.setDescription(request.description());
        workspaceRepository.saveAndFlush(workspace);

        WorkspaceMember owner = new WorkspaceMember();
        owner.setWorkspaceId(workspace.getId());
        owner.setUserId(userId);
        owner.setRole(WorkspaceRole.OWNER);
        memberRepository.save(owner);
        agentRegistry.ensureTeam(workspace.getId());
        return WorkspaceResponse.from(workspace, WorkspaceRole.OWNER);
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public WorkspaceResponse get(UUID workspaceId) {
        return WorkspaceResponse.from(find(workspaceId), access.roleOf(workspaceId).orElseThrow());
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public WorkspaceResponse update(UUID workspaceId, WorkspaceUpdateRequest request) {
        Workspace workspace = find(workspaceId);
        if (request.name() != null) {
            workspace.setName(request.name().trim());
        }
        if (request.description() != null) {
            workspace.setDescription(request.description());
        }
        if (request.settings() != null) {
            // settings decide what agents may do without asking (autoApplyKnownFixes), so only the owner changes them
            if (!access.isOwner(workspaceId)) {
                throw new org.springframework.security.access.AccessDeniedException("Only the owner can change settings");
            }
            workspace.setSettings(request.settings());
        }
        workspaceRepository.saveAndFlush(workspace);
        return WorkspaceResponse.from(workspace, access.roleOf(workspaceId).orElseThrow());
    }

    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId) {
        workspaceRepository.delete(find(workspaceId));
    }

    Workspace find(UUID workspaceId) {
        return workspaceRepository.findById(workspaceId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
    }
}
