package com.researchgraph.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class DemoApiTest extends ApiTestBase {

    @Autowired
    private DemoCleanup cleanup;

    @Autowired
    private DemoAccounts demoAccounts;

    private TestUser startDemo(UUID[] workspaceOut) throws Exception {
        JsonNode body = read(send(post("/api/v1/auth/demo"), null, null).andExpect(status().isCreated()));
        workspaceOut[0] = UUID.fromString(body.get("workspaceId").asText());
        return testUser(UUID.fromString(body.at("/tokens/user/id").asText()), body.at("/tokens/user/email").asText(),
                body.at("/tokens/accessToken").asText(), body.at("/tokens/refreshToken").asText());
    }

    @Test
    void startSignsInAFreshUserWhoOwnsAWorkspaceWithTheSampleLoaded() throws Exception {
        UUID[] workspace = new UUID[1];
        TestUser demo = startDemo(workspace);

        assertThat(demo.email()).endsWith("@" + DemoService.DEMO_EMAIL_DOMAIN);
        getAs(demo, "/api/v1/auth/me").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value(org.hamcrest.Matchers.startsWith("Demo visitor ")));
        getAs(demo, "/api/v1/workspaces/{id}", workspace[0]).andExpect(status().isOk())
                .andExpect(jsonPath("$.myRole").value("OWNER"));
        getAs(demo, "/api/v1/workspaces/{id}/nodes", workspace[0]).andExpect(jsonPath("$.length()").value(3));
        getAs(demo, "/api/v1/workspaces/{id}/experiments", workspace[0]).andExpect(jsonPath("$.length()").value(1));
        assertThat(jdbc.queryForObject("select is_demo from users where id = ?", Boolean.class, demo.id())).isTrue();
    }

    @Test
    void everyCallMakesANewAccountAndTheyCannotSeeEachOther() throws Exception {
        UUID[] first = new UUID[1];
        UUID[] second = new UUID[1];
        TestUser a = startDemo(first);
        TestUser b = startDemo(second);

        assertThat(a.id()).isNotEqualTo(b.id());
        getAs(b, "/api/v1/workspaces/{id}", first[0]).andExpect(status().isForbidden());
    }

    @Test
    void onlyAWorkspaceOwnedByADemoAccountCountsAsADemoWorkspace() throws Exception {
        UUID[] demoWorkspace = new UUID[1];
        TestUser demo = startDemo(demoWorkspace);
        UUID ordinaryWorkspace = createWorkspace(register());

        assertThat(demoAccounts.demoOwnerOf(demoWorkspace[0])).contains(demo.id());
        assertThat(demoAccounts.demoOwnerOf(ordinaryWorkspace)).isEmpty();
        assertThat(demoAccounts.demoOwnerOf(UUID.randomUUID())).isEmpty();
    }

    @Test
    void theLoginFormCannotOpenADemoAccount() throws Exception {
        TestUser demo = startDemo(new UUID[1]);

        send(post("/api/v1/auth/login"), null, Map.of("email", demo.email(), "password", PASSWORD))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void cleanupDeletesOnlyDemoAccountsOlderThanTheCutoffWithTheirWorkspaces() throws Exception {
        UUID[] oldWorkspace = new UUID[1];
        UUID[] freshWorkspace = new UUID[1];
        TestUser old = startDemo(oldWorkspace);
        TestUser fresh = startDemo(freshWorkspace);
        TestUser regular = register();
        UUID regularWorkspace = createWorkspace(regular);
        // a regular account that is just as old must stay
        jdbc.update("update users set created_at = ? where id in (?, ?)",
                java.sql.Timestamp.from(Instant.now().minusSeconds(7200)), old.id(), regular.id());

        int removed = cleanup.removeCreatedBefore(Instant.now().minusSeconds(3600));

        assertThat(removed).isGreaterThanOrEqualTo(1);
        assertThat(exists("users", old.id())).isFalse();
        assertThat(exists("workspaces", oldWorkspace[0])).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from nodes where workspace_id = ?", Integer.class,
                oldWorkspace[0])).isZero();
        assertThat(exists("users", fresh.id())).isTrue();
        assertThat(exists("workspaces", freshWorkspace[0])).isTrue();
        assertThat(exists("users", regular.id())).isTrue();
        assertThat(exists("workspaces", regularWorkspace)).isTrue();
    }

    private boolean exists(String table, UUID id) {
        return jdbc.queryForObject("select count(*) from " + table + " where id = ?", Integer.class, id) > 0;
    }
}
