package com.researchgraph.workspace;

import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.common.ApiException;
import com.researchgraph.workspace.WorkspaceDtos.MemberRequest;
import com.researchgraph.workspace.WorkspaceDtos.MemberResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Only the owner manages members. There is exactly one owner and it cannot be removed or demoted. */
@Service
@RequiredArgsConstructor
public class MemberService {

    private final WorkspaceMemberRepository memberRepository;
    private final UserRepository userRepository;

    //gets everyone is this workspace with the name, email and role
    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<MemberResponse> list(UUID workspaceId) {
        List<WorkspaceMember> members = memberRepository.findByWorkspaceId(workspaceId);
        List<User> usersList = userRepository.findAllById(members.stream().map(WorkspaceMember::getUserId).toList());
        Map<UUID, User> users = usersList.stream().collect(Collectors.toMap(User::getId, u -> u));

        return members.stream()
                .filter(member -> users.containsKey(member.getUserId()))
                .map(member -> toResponse(member, users.get(member.getUserId())))
                .toList();
    }

    //Adds a member to the workspace with the help of email
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public MemberResponse add(UUID workspaceId, MemberRequest request) {
        rejectOwnerRole(request.role());
        User user = userRepository.findByEmailIgnoreCase(request.email().trim())
                .orElseThrow(() -> ApiException.notFound("No user with this email. They need to register first."));
        if (memberRepository.findByWorkspaceIdAndUserId(workspaceId, user.getId()).isPresent()) {
            throw ApiException.conflict("This user is already a member");
        }
        WorkspaceMember member = new WorkspaceMember();
        member.setWorkspaceId(workspaceId);
        member.setUserId(user.getId());
        member.setRole(request.role());
        return toResponse(memberRepository.saveAndFlush(member), user);
    }

    //Updates the role of the member present in the workspace
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public MemberResponse changeRole(UUID workspaceId, UUID userId, WorkspaceRole role) {
        rejectOwnerRole(role);
        WorkspaceMember member = findNonOwner(workspaceId, userId, "The owner's role cannot be changed");
        member.setRole(role);
        memberRepository.saveAndFlush(member);
        User user = userRepository.findById(userId).orElseThrow(() -> ApiException.notFound("Member not found"));
        return toResponse(member, user);
    }

    //Removes the member from the workspace, the owner can't be removed
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public void remove(UUID workspaceId, UUID userId) {
        memberRepository.delete(findNonOwner(workspaceId, userId, "The owner cannot be removed"));
    }

    //Finds a member to change or remove and refuses if it's owner
    private WorkspaceMember findNonOwner(UUID workspaceId, UUID userId, String ownerMessage) {
        WorkspaceMember member = memberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .orElseThrow(() -> ApiException.notFound("Member not found"));
        if (member.getRole() == WorkspaceRole.OWNER) {
            throw ApiException.badRequest(ownerMessage);
        }
        return member;
    }

    //Helper method to reject if the member is given as the owner role
    private static void rejectOwnerRole(WorkspaceRole role) {
        if (role == WorkspaceRole.OWNER) {
            throw ApiException.badRequest("Members can only be EDITOR or VIEWER");
        }
    }

    //Turns a member and the user into the response
    private static MemberResponse toResponse(WorkspaceMember member, User user) {
        return new MemberResponse(user.getId(), user.getEmail(), user.getDisplayName(), member.getRole(),
                member.getCreatedAt());
    }
}
