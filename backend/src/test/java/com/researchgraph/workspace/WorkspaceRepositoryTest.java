package com.researchgraph.workspace;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.auth.User;
import com.researchgraph.support.PostgresTestBase;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

class WorkspaceRepositoryTest extends PostgresTestBase {

    @Autowired
    private WorkspaceMemberRepository memberRepository;

    @Autowired
    private ShareLinkRepository shareLinkRepository;

    @Test
    void storesSettingsAsJson() {
        Workspace workspace = newWorkspace();
        workspace.setSettings(Map.of("autoApplyKnownFixes", true));
        workspaceRepository.saveAndFlush(workspace);
        flushAndClear();

        Workspace loaded = workspaceRepository.findById(workspace.getId()).orElseThrow();
        assertThat(loaded.getSettings()).containsEntry("autoApplyKnownFixes", true);
    }

    @Test
    void listsWorkspacesForMember() {
        Workspace workspace = newWorkspace();
        Workspace other = newWorkspace();
        User editor = newUser();
        memberRepository.saveAndFlush(member(workspace, editor, WorkspaceRole.EDITOR));

        assertThat(workspaceRepository.findAllForMember(editor.getId()))
                .extracting(Workspace::getId)
                .containsExactly(workspace.getId())
                .doesNotContain(other.getId());
        assertThat(memberRepository.findByWorkspaceIdAndUserId(workspace.getId(), editor.getId()))
                .hasValueSatisfying(m -> assertThat(m.getRole()).isEqualTo(WorkspaceRole.EDITOR));
    }

    @Test
    void rejectsSameUserTwiceInOneWorkspace() {
        Workspace workspace = newWorkspace();
        User user = newUser();
        memberRepository.saveAndFlush(member(workspace, user, WorkspaceRole.VIEWER));

        assertThatThrownBy(() -> memberRepository.saveAndFlush(member(workspace, user, WorkspaceRole.EDITOR)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void findsOnlyActiveShareLinks() {
        Workspace workspace = newWorkspace();
        ShareLink active = shareLink(workspace, "active-token", false);
        shareLink(workspace, "revoked-token", true);

        assertThat(shareLinkRepository.findByTokenAndRevokedFalse("active-token"))
                .hasValueSatisfying(link -> assertThat(link.getId()).isEqualTo(active.getId()));
        assertThat(shareLinkRepository.findByTokenAndRevokedFalse("revoked-token")).isEmpty();
    }

    private static WorkspaceMember member(Workspace workspace, User user, WorkspaceRole role) {
        WorkspaceMember member = new WorkspaceMember();
        member.setWorkspaceId(workspace.getId());
        member.setUserId(user.getId());
        member.setRole(role);
        return member;
    }

    private ShareLink shareLink(Workspace workspace, String token, boolean revoked) {
        ShareLink link = new ShareLink();
        link.setWorkspaceId(workspace.getId());
        link.setToken(token);
        link.setRevoked(revoked);
        link.setExpiresAt(Instant.now().plus(7, ChronoUnit.DAYS));
        return shareLinkRepository.saveAndFlush(link);
    }
}
