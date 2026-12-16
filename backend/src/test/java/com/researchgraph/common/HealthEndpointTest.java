package com.researchgraph.common;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import org.junit.jupiter.api.Test;

class HealthEndpointTest extends ApiTestBase {

    @Test
    void healthIsPublicAndShowsNoDetails() throws Exception {
        getAs(null, "/actuator/health")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void otherActuatorPathsNeedALogin() throws Exception {
        getAs(null, "/actuator").andExpect(status().isUnauthorized());
        getAs(null, "/actuator/env").andExpect(status().isUnauthorized());
    }
}
