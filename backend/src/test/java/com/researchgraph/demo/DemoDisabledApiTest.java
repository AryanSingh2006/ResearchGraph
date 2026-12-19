package com.researchgraph.demo;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = "researchgraph.demo.enabled=false")
class DemoDisabledApiTest extends ApiTestBase {

    @Test
    void startIsNotFoundWhenTheDemoIsSwitchedOff() throws Exception {
        send(post("/api/v1/auth/demo"), null, null).andExpect(status().isNotFound());
    }
}
