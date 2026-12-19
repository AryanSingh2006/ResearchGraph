package com.researchgraph.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Full app over MockMvc against the shared Postgres, with the fake LLM. Requests commit, so every test uses fresh
 * users.
 */
@SpringBootTest(properties = {
        "researchgraph.jwt.secret=test-secret-that-is-at-least-32-characters-long",
        // agent jobs run on the request thread right after commit, and the best agent always wins
        "researchgraph.agents.run-inline=true",
        "researchgraph.agents.explore-rate=0",
        // the Reader may read pages from a test server on localhost
        "researchgraph.fetch.allow-private-hosts=true",
        // cut-offs that fit the fake model's hashed word vectors
        "researchgraph.workers.cluster-similarity=0.3",
        "researchgraph.workers.link-similarity=0.3",
        // tests create many users from one address; RateLimitApiTest sets low limits itself
        "researchgraph.rate-limit.login-per-minute=100000",
        "researchgraph.rate-limit.register-per-hour=100000",
        "researchgraph.rate-limit.demo-per-hour=100000"})
@AutoConfigureMockMvc
@Import(FakeLlmConfig.class)
public abstract class ApiTestBase {

    protected static final String PASSWORD = "correct-horse-battery";

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = SharedPostgres.CONTAINER;

    @Autowired
    protected FakeRunnerClient runnerFake;

    @Autowired
    protected FakeLlmClient llm;

    @AfterEach
    void resetFakeLlm() {
        llm.reset();
        runnerFake.reset();
    }

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected ObjectMapper objectMapper;

    @Autowired
    protected JdbcTemplate jdbc;

    protected record TestUser(UUID id, String email, String accessToken, String refreshToken) {
    }

    /** For tests outside this package, whose sessions come from somewhere other than register(). */
    protected static TestUser testUser(UUID id, String email, String accessToken, String refreshToken) {
        return new TestUser(id, email, accessToken, refreshToken);
    }

    protected TestUser register() throws Exception {
        String email = "user-" + UUID.randomUUID() + "@example.com";
        JsonNode body = read(send(post("/api/v1/auth/register"), null,
                Map.of("email", email, "password", PASSWORD, "displayName", "Test User " + UUID.randomUUID()))
                .andExpect(status().isCreated()));
        return new TestUser(UUID.fromString(body.at("/user/id").asText()), email,
                body.get("accessToken").asText(), body.get("refreshToken").asText());
    }

    protected UUID createWorkspace(TestUser owner) throws Exception {
        JsonNode body = read(send(post("/api/v1/workspaces"), owner, Map.of("name", "Dropout study"))
                .andExpect(status().isCreated()));
        return UUID.fromString(body.get("id").asText());
    }

    protected void addMember(TestUser owner, UUID workspaceId, TestUser member, String role) throws Exception {
        send(post("/api/v1/workspaces/{id}/members", workspaceId), owner,
                Map.of("email", member.email(), "role", role))
                .andExpect(status().isCreated());
    }

    protected UUID createNode(TestUser user, UUID workspaceId, Map<String, Object> body) throws Exception {
        JsonNode node = read(postAs(user, body, "/api/v1/workspaces/{id}/nodes", workspaceId)
                .andExpect(status().isCreated()));
        return UUID.fromString(node.get("id").asText());
    }

    protected UUID createNode(TestUser user, UUID workspaceId, String title) throws Exception {
        return createNode(user, workspaceId, Map.of("type", "PAPER", "title", title));
    }

    protected UUID createId(TestUser user, Object body, String path, Object... vars) throws Exception {
        JsonNode created = read(postAs(user, body, path, vars).andExpect(status().isCreated()));
        return UUID.fromString(created.get("id").asText());
    }

    /**
     * An experiment on the built-in template. Planner and EnvSetup run inline, so when this returns the first run
     * exists and its RUN_EXPERIMENT action waits for approval.
     */
    protected JsonNode plannedExperiment(TestUser user, UUID workspaceId, Map<String, Object> extra) throws Exception {
        Map<String, Object> body = new java.util.HashMap<>(Map.of("title", "Dropout on two-moons",
                "template", "dropout_two_moons", "reportedMetrics", Map.of("test_accuracy", 0.83)));
        body.putAll(extra);
        JsonNode created = read(postAs(user, body, "/api/v1/workspaces/{id}/experiments", workspaceId)
                .andExpect(status().isCreated()));
        return read(getAs(user, "/api/v1/workspaces/{id}/experiments/{x}", workspaceId, created.get("id").asText())
                .andExpect(status().isOk()));
    }

    /** Id of the action that runs the experiment's latest run. */
    protected String runActionId(JsonNode experiment) {
        JsonNode runs = experiment.get("runs");
        return runs.get(runs.size() - 1).get("agentActionId").asText();
    }

    /** Map event types of a workspace, oldest first. */
    protected java.util.List<String> eventTypes(UUID workspaceId) {
        return jdbc.queryForList("select event_type from map_events where workspace_id = ? order by id",
                String.class, workspaceId);
    }

    protected ResultActions getAs(TestUser user, String path, Object... vars) throws Exception {
        return send(get(path, vars), user, null);
    }

    protected ResultActions postAs(TestUser user, Object body, String path, Object... vars) throws Exception {
        return send(post(path, vars), user, body);
    }

    protected ResultActions patchAs(TestUser user, Object body, String path, Object... vars) throws Exception {
        return send(patch(path, vars), user, body);
    }

    protected ResultActions deleteAs(TestUser user, String path, Object... vars) throws Exception {
        return send(delete(path, vars), user, null);
    }

    /** user == null sends no Authorization header. */
    protected ResultActions send(MockHttpServletRequestBuilder request, TestUser user, Object body) throws Exception {
        if (user != null) {
            request.header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken());
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
        }
        return mvc.perform(request);
    }

    protected JsonNode read(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }
}
