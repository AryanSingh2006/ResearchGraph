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
import org.springframework.beans.factory.annotation.Autowired;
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

/** Full app over MockMvc against the shared Postgres. Requests commit, so every test uses fresh users. */
@SpringBootTest(properties = "researchgraph.jwt.secret=test-secret-that-is-at-least-32-characters-long")
@AutoConfigureMockMvc
public abstract class ApiTestBase {

    protected static final String PASSWORD = "correct-horse-battery";

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = SharedPostgres.CONTAINER;

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected ObjectMapper objectMapper;

    @Autowired
    protected JdbcTemplate jdbc;

    protected record TestUser(UUID id, String email, String accessToken, String refreshToken) {
    }

    protected TestUser register() throws Exception {
        String email = "user-" + UUID.randomUUID() + "@example.com";
        JsonNode body = read(send(post("/api/v1/auth/register"), null,
                Map.of("email", email, "password", PASSWORD, "displayName", "Test User"))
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
