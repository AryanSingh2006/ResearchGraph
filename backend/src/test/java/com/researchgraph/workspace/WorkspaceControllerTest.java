package com.researchgraph.workspace;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class WorkspaceControllerTest extends ApiTestBase {

    private static final String WORKSPACE = "/api/v1/workspaces/{id}";

    @Test
    void ownerCanCreateListGetUpdateAndDelete() throws Exception {
        TestUser owner = register();

        postAs(owner, Map.of("name", "  Dropout study  ", "description", "Reproduce Srivastava 2014"), "/api/v1/workspaces")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Dropout study"))
                .andExpect(jsonPath("$.myRole").value("OWNER"))
                .andExpect(jsonPath("$.ownerId").value(owner.id().toString()));
        UUID workspaceId = createWorkspace(owner);

        getAs(owner, "/api/v1/workspaces")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        getAs(owner, WORKSPACE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(workspaceId.toString()));
        patchAs(owner, Map.of("name", "Renamed", "settings", Map.of("autoApplyKnownFixes", true)), WORKSPACE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Renamed"))
                .andExpect(jsonPath("$.description").value((Object) null))
                .andExpect(jsonPath("$.settings.autoApplyKnownFixes").value(true));
        deleteAs(owner, WORKSPACE, workspaceId).andExpect(status().isNoContent());
        getAs(owner, WORKSPACE, workspaceId).andExpect(status().isForbidden());
    }

    @Test
    void patchKeepsFieldsThatAreNotSent() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        patchAs(owner, Map.of("description", "kept"), WORKSPACE, workspaceId).andExpect(status().isOk());

        patchAs(owner, Map.of("name", "Only the name"), WORKSPACE, workspaceId)
                .andExpect(jsonPath("$.description").value("kept"));
        patchAs(owner, Map.of("name", "   "), WORKSPACE, workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.name").exists());
    }

    @Test
    void rolesDecideWhoCanEditAndDelete() throws Exception {
        TestUser owner = register();
        TestUser editor = register();
        TestUser viewer = register();
        UUID workspaceId = createWorkspace(owner);
        addMember(owner, workspaceId, editor, "EDITOR");
        addMember(owner, workspaceId, viewer, "VIEWER");

        getAs(viewer, WORKSPACE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.myRole").value("VIEWER"));
        patchAs(viewer, Map.of("name", "nope"), WORKSPACE, workspaceId)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("You do not have access to this resource"));
        patchAs(editor, Map.of("name", "Edited by editor"), WORKSPACE, workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.myRole").value("EDITOR"));
        deleteAs(editor, WORKSPACE, workspaceId).andExpect(status().isForbidden());
        deleteAs(viewer, WORKSPACE, workspaceId).andExpect(status().isForbidden());
    }

    @Test
    void outsidersCannotTellMissingFromForbidden() throws Exception {
        TestUser owner = register();
        TestUser stranger = register();
        UUID workspaceId = createWorkspace(owner);

        getAs(stranger, WORKSPACE, workspaceId).andExpect(status().isForbidden());
        getAs(stranger, WORKSPACE, UUID.randomUUID()).andExpect(status().isForbidden());
        getAs(stranger, "/api/v1/workspaces").andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void badIdAndMissingNameAreBadRequests() throws Exception {
        TestUser owner = register();

        getAs(owner, "/api/v1/workspaces/not-a-uuid")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Invalid value for 'workspaceId'"));
        postAs(owner, Map.of("description", "no name"), "/api/v1/workspaces")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details.name").exists());
    }

    @Test
    void workspacesNeedLogin() throws Exception {
        getAs(null, "/api/v1/workspaces").andExpect(status().isUnauthorized());
    }
}
