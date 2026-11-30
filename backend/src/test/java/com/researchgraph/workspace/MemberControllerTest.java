package com.researchgraph.workspace;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class MemberControllerTest extends ApiTestBase {

    private static final String MEMBERS = "/api/v1/workspaces/{id}/members";
    private static final String MEMBER = "/api/v1/workspaces/{id}/members/{userId}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void ownerInvitesByEmailAndEveryMemberCanSeeTheList() throws Exception {
        TestUser viewer = register();

        postAs(owner, Map.of("email", viewer.email().toUpperCase(), "role", "VIEWER"), MEMBERS, workspaceId)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.userId").value(viewer.id().toString()))
                .andExpect(jsonPath("$.role").value("VIEWER"));
        getAs(viewer, MEMBERS, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.role == 'OWNER')].userId").value(owner.id().toString()));
    }

    @Test
    void inviteErrors() throws Exception {
        TestUser editor = register();
        addMember(owner, workspaceId, editor, "EDITOR");

        postAs(owner, Map.of("email", "nobody-" + UUID.randomUUID() + "@example.com", "role", "VIEWER"), MEMBERS, workspaceId)
                .andExpect(status().isNotFound());
        postAs(owner, Map.of("email", editor.email(), "role", "VIEWER"), MEMBERS, workspaceId)
                .andExpect(status().isConflict());
        postAs(owner, Map.of("email", register().email(), "role", "OWNER"), MEMBERS, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Members can only be EDITOR or VIEWER"));
        postAs(owner, Map.of("email", register().email(), "role", "ADMIN"), MEMBERS, workspaceId)
                .andExpect(status().isBadRequest());
    }

    @Test
    void onlyOwnerManagesMembers() throws Exception {
        TestUser editor = register();
        addMember(owner, workspaceId, editor, "EDITOR");

        postAs(editor, Map.of("email", register().email(), "role", "VIEWER"), MEMBERS, workspaceId)
                .andExpect(status().isForbidden());
        patchAs(editor, Map.of("role", "VIEWER"), MEMBER, workspaceId, editor.id())
                .andExpect(status().isForbidden());
        deleteAs(editor, MEMBER, workspaceId, owner.id())
                .andExpect(status().isForbidden());
    }

    @Test
    void ownerChangesRolesButCannotDemoteOrRemoveThemselves() throws Exception {
        TestUser member = register();
        addMember(owner, workspaceId, member, "VIEWER");

        patchAs(owner, Map.of("role", "EDITOR"), MEMBER, workspaceId, member.id())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("EDITOR"));
        patchAs(member, Map.of("name", "editor can edit now"), "/api/v1/workspaces/{id}", workspaceId)
                .andExpect(status().isOk());
        patchAs(owner, Map.of("role", "VIEWER"), MEMBER, workspaceId, owner.id())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("The owner's role cannot be changed"));
        deleteAs(owner, MEMBER, workspaceId, owner.id())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("The owner cannot be removed"));
        deleteAs(owner, MEMBER, workspaceId, UUID.randomUUID())
                .andExpect(status().isNotFound());
    }

    @Test
    void removedMemberLosesAccess() throws Exception {
        TestUser member = register();
        addMember(owner, workspaceId, member, "EDITOR");

        deleteAs(owner, MEMBER, workspaceId, member.id()).andExpect(status().isNoContent());
        getAs(member, "/api/v1/workspaces/{id}", workspaceId).andExpect(status().isForbidden());
    }
}
