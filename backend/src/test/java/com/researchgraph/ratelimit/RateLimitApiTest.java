package com.researchgraph.ratelimit;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@TestPropertySource(properties = {
        "researchgraph.rate-limit.login-per-minute=2",
        "researchgraph.rate-limit.register-per-hour=1",
        "researchgraph.demo.enabled=true",
        "researchgraph.rate-limit.demo-per-hour=1"})
class RateLimitApiTest extends ApiTestBase {

    private static final Map<String, String> WRONG_LOGIN =
            Map.of("email", "nobody@example.com", "password", "wrong-password");

    @Test
    void loginIsBlockedAfterTheLimitForThatAddressOnly() throws Exception {
        for (int i = 0; i < 2; i++) {
            send(from("203.0.113.1", "/api/v1/auth/login"), null, WRONG_LOGIN).andExpect(status().isUnauthorized());
        }

        send(from("203.0.113.1", "/api/v1/auth/login"), null, WRONG_LOGIN)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.message").isNotEmpty());

        send(from("203.0.113.2", "/api/v1/auth/login"), null, WRONG_LOGIN).andExpect(status().isUnauthorized());
    }

    @Test
    void registrationHasItsOwnLimit() throws Exception {
        send(from("203.0.113.3", "/api/v1/auth/register"), null, Map.of()).andExpect(status().isBadRequest());

        send(from("203.0.113.3", "/api/v1/auth/register"), null, Map.of()).andExpect(status().isTooManyRequests());
    }

    @Test
    void demoSignInHasItsOwnLimit() throws Exception {
        send(from("203.0.113.4", "/api/v1/auth/demo"), null, null).andExpect(status().isCreated());

        send(from("203.0.113.4", "/api/v1/auth/demo"), null, null)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
    }

    private static MockHttpServletRequestBuilder from(String address, String path) {
        return post(path).with(request -> {
            request.setRemoteAddr(address);
            return request;
        });
    }
}
