package com.researchgraph.common;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.researchgraph.support.ApiTestBase;
import org.junit.jupiter.api.Test;

class OpenApiTest extends ApiTestBase {

    @Test
    void apiDocsArePublicAndListTheEndpoints() throws Exception {
        getAs(null, "/v3/api-docs")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("ResearchGraph API"))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme").value("bearer"))
                .andExpect(jsonPath("$.paths['/api/v1/auth/login']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/workspaces/{workspaceId}/members']").exists())
                .andExpect(jsonPath("$.paths['/api/v1/shared/{token}']").exists());
    }

    @Test
    void unknownPathUsesTheSameErrorBody() throws Exception {
        TestUser user = register();

        getAs(user, "/api/v1/does-not-exist")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.path").value("/api/v1/does-not-exist"));
    }
}
