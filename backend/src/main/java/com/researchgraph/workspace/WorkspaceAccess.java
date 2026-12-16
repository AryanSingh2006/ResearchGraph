package com.researchgraph.workspace;

import com.researchgraph.auth.CurrentUser;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Used in @PreAuthorize on service methods, e.g. {@code @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")}.
 * A missing workspace and a workspace you are not in both return false, so ids cannot be probed.
 */
@Component("workspaceAccess")
@RequiredArgsConstructor
public class WorkspaceAccess {

    private final WorkspaceMemberRepository memberRepository;

    public boolean canView(UUID workspaceId) {
        return has(workspaceId, WorkspaceRole.VIEWER);
    }

    public boolean canEdit(UUID workspaceId) {
        return has(workspaceId, WorkspaceRole.EDITOR);
    }

    public boolean isOwner(UUID workspaceId) {
        return has(workspaceId, WorkspaceRole.OWNER);
    }

    //Finds the role of the current user with the  workspace id and then .maps the swaps the row for the role
    public Optional<WorkspaceRole> roleOf(UUID workspaceId) {
        return memberRepository.findByWorkspaceIdAndUserId(workspaceId, CurrentUser.id()) .map(WorkspaceMember::getRole);
    }

    //Gets the current user role and checks it's at least the required one
    private boolean has(UUID workspaceId, WorkspaceRole required) {
        return roleOf(workspaceId).map(role -> role.atLeast(required)).orElse(false);
    }
}
