package com.researchgraph.workspace;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ShareLinkControllerTest extends ApiTestBase {

    private static final String LINKS = "/api/v1/workspaces/{id}/share-links";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void ownerCreatesLinkAndAnyoneCanOpenItWithoutLogin() throws Exception {
        JsonNode link = read(postAs(owner, Map.of("expiresInDays", 7), LINKS, workspaceId)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.expiresAt").isNotEmpty()));
        String token = link.get("token").asText();
        assertThat(token).hasSizeGreaterThanOrEqualTo(43);
        assertThat(link.get("path").asText()).isEqualTo("/api/v1/shared/" + token);

        getAs(null, "/api/v1/shared/{token}", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.workspaceId").value(workspaceId.toString()))
                .andExpect(jsonPath("$.name").value("Dropout study"));
        getAs(owner, LINKS, workspaceId)
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void sharedViewShowsTheMapWithAcceptedLinksOnly() throws Exception {
        UUID paper = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout", "content", "secret full text"));
        UUID question = createNode(owner, workspaceId, "Does it help?");
        createId(owner, Map.of("sourceId", question, "targetId", paper), "/api/v1/workspaces/{id}/edges", workspaceId);
        jdbc.update("insert into edges (workspace_id, source_id, target_id, status) values (?, ?, ?, 'SUGGESTED')",
                workspaceId, paper, question);
        createId(owner, Map.of("name", "Regularisation"), "/api/v1/workspaces/{id}/topics", workspaceId);
        String token = read(postAs(owner, null, LINKS, workspaceId)).get("token").asText();

        getAs(null, "/api/v1/shared/{token}", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.map.nodes.length()").value(2))
                .andExpect(jsonPath("$.map.nodes[0].content").doesNotExist())
                .andExpect(jsonPath("$.map.edges.length()").value(1))
                .andExpect(jsonPath("$.map.edges[0].status").value("ACCEPTED"))
                .andExpect(jsonPath("$.map.topics[0].name").value("Regularisation"));
    }

    @Test
    void linkWithoutBodyNeverExpires() throws Exception {
        postAs(owner, null, LINKS, workspaceId)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.expiresAt").value((Object) null));
        postAs(owner, Map.of("expiresInDays", 0), LINKS, workspaceId)
                .andExpect(status().isBadRequest());
    }

    @Test
    void revokedAndExpiredLinksStopWorking() throws Exception {
        JsonNode revoked = read(postAs(owner, null, LINKS, workspaceId));
        JsonNode expired = read(postAs(owner, Map.of("expiresInDays", 1), LINKS, workspaceId));

        deleteAs(owner, LINKS + "/{linkId}", workspaceId, revoked.get("id").asText())
                .andExpect(status().isNoContent());
        jdbc.update("update share_links set expires_at = now() - interval '1 minute' where id = ?::uuid",
                expired.get("id").asText());

        getAs(null, "/api/v1/shared/{token}", revoked.get("token").asText())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Share link not found or expired"));
        getAs(null, "/api/v1/shared/{token}", expired.get("token").asText())
                .andExpect(status().isNotFound());
        getAs(null, "/api/v1/shared/{token}", "made-up-token")
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyOwnerManagesLinks() throws Exception {
        TestUser editor = register();
        addMember(owner, workspaceId, editor, "EDITOR");

        postAs(editor, null, LINKS, workspaceId).andExpect(status().isForbidden());
        getAs(editor, LINKS, workspaceId).andExpect(status().isForbidden());
        deleteAs(owner, LINKS + "/{linkId}", workspaceId, UUID.randomUUID()).andExpect(status().isNotFound());
    }
}
