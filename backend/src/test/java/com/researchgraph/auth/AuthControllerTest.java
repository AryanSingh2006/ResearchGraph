package com.researchgraph.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

class AuthControllerTest extends ApiTestBase {

    @Test
    void registerReturnsTokensAndUser() throws Exception {
        String email = "new-" + java.util.UUID.randomUUID() + "@example.com";
        send(post("/api/v1/auth/register"), null, Map.of("email", email, "password", PASSWORD, "displayName", "Ada " + java.util.UUID.randomUUID()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.expiresIn").value(900))
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist());
    }

    @Test
    void registerRejectsDuplicateEmailInAnyCase() throws Exception {
        TestUser user = register();

        send(post("/api/v1/auth/register"), null,
                Map.of("email", user.email().toUpperCase(), "password", PASSWORD, "displayName", "Copy"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("This email is already registered"));
    }

    @Test
    void registerRejectsTakenDisplayNameInAnyCaseAndTrimsIt() throws Exception {
        String name = "Grace " + java.util.UUID.randomUUID();
        send(post("/api/v1/auth/register"), null,
                Map.of("email", "g-" + java.util.UUID.randomUUID() + "@example.com", "password", PASSWORD,
                        "displayName", "  " + name + "  "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.displayName").value(name));

        send(post("/api/v1/auth/register"), null,
                Map.of("email", "g-" + java.util.UUID.randomUUID() + "@example.com", "password", PASSWORD,
                        "displayName", name.toUpperCase()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(AuthService.DISPLAY_NAME_TAKEN));
    }

    @Test
    void registerValidatesInputWithFieldDetails() throws Exception {
        send(post("/api/v1/auth/register"), null, Map.of("email", "not-an-email", "password", "short", "displayName", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Validation failed"))
                .andExpect(jsonPath("$.path").value("/api/v1/auth/register"))
                .andExpect(jsonPath("$.timestamp").isNotEmpty())
                .andExpect(jsonPath("$.details.email").exists())
                .andExpect(jsonPath("$.details.password").exists())
                .andExpect(jsonPath("$.details.displayName").exists());
    }

    @Test
    void malformedJsonIsBadRequest() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType("application/json").content("{not json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void loginWorksAndWrongPasswordGivesSameMessageAsUnknownEmail() throws Exception {
        TestUser user = register();

        send(post("/api/v1/auth/login"), null, Map.of("email", user.email(), "password", PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(user.id().toString()));
        send(post("/api/v1/auth/login"), null, Map.of("email", user.email(), "password", "wrong-password"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value(AuthService.BAD_LOGIN));
        send(post("/api/v1/auth/login"), null, Map.of("email", "nobody@example.com", "password", PASSWORD))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value(AuthService.BAD_LOGIN));
    }

    @Test
    void meNeedsAValidToken() throws Exception {
        TestUser user = register();

        getAs(user, "/api/v1/auth/me")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(user.email()));
        mvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Authentication required"))
                .andExpect(jsonPath("$.path").value("/api/v1/auth/me"));
        mvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer not.a.jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid or expired token"));
    }

    @Test
    void refreshRotatesTokensAndOldTokenStopsWorking() throws Exception {
        TestUser user = register();

        JsonNode rotated = read(send(post("/api/v1/auth/refresh"), null, Map.of("refreshToken", user.refreshToken()))
                .andExpect(status().isOk()));
        assertThat(rotated.get("refreshToken").asText()).isNotEqualTo(user.refreshToken());

        send(post("/api/v1/auth/refresh"), null, Map.of("refreshToken", user.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value(AuthService.BAD_REFRESH));
        send(post("/api/v1/auth/refresh"), null, Map.of("refreshToken", rotated.get("refreshToken").asText()))
                .andExpect(status().isOk());
    }

    @Test
    void expiredRefreshTokenIsRejected() throws Exception {
        TestUser user = register();
        jdbc.update("update refresh_tokens set expires_at = now() - interval '1 minute' where token_hash = ?",
                TokenService.hash(user.refreshToken()));

        send(post("/api/v1/auth/refresh"), null, Map.of("refreshToken", user.refreshToken()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshTokensAreStoredOnlyAsHashes() throws Exception {
        TestUser user = register();

        Integer plain = jdbc.queryForObject("select count(*) from refresh_tokens where token_hash = ?",
                Integer.class, user.refreshToken());
        assertThat(plain).isZero();
    }
}
