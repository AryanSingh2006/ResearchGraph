package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

/**
 * Runs with the real demo profile (retire after 3 rated actions, spawn after 2 repeats), only without the
 * demo pause and random exploration, so retire, merge and spawn happen exactly when expected.
 */
@ActiveProfiles("demo")
@TestPropertySource(properties = {"researchgraph.agents.simulated-delay=0s", "researchgraph.agents.explore-rate=0"})
class DemoProfileTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void aLinkerRetiresAfterThreeRejectedSuggestionsAndTheOtherTakesOver() throws Exception {
        for (String title : List.of("Dropout neural network training overfitting", "Neural network dropout training tricks",
                "Dropout training for deep neural network models", "Overfitting in neural network training with dropout")) {
            createNode(owner, workspaceId, Map.of("type", "PAGE", "title", title));
        }
        postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "agentId", agent("Linker (keywords)").get("id").asText()),
                W + "/tasks", workspaceId).andExpect(status().isAccepted());
        List<String> suggestions = read(getAs(owner, W + "/edges?status=SUGGESTED", workspaceId)).findValuesAsText("id");
        assertThat(suggestions).hasSizeGreaterThanOrEqualTo(3);

        for (String edge : suggestions.subList(0, 3)) {
            postAs(owner, null, W + "/edges/{e}/reject", workspaceId, edge).andExpect(status().isOk());
        }

        assertThat(agent("Linker (keywords)").get("state").asText()).isEqualTo("RETIRED");
        assertThat(agent("Linker (embeddings)").get("state").asText()).isEqualTo("IDLE");
        postAs(owner, Map.of("taskType", "SUGGEST_LINKS"), W + "/tasks", workspaceId)
                .andExpect(jsonPath("$.agentName").value("Linker (embeddings)"));
    }

    @Test
    void aSpecialistSpawnsAfterTwoRepeatsAndMergesBackWhenItDoesBadly() throws Exception {
        findSources(false, null);
        assertThat(read(getAs(owner, W + "/agents", workspaceId))).hasSize(10);
        findSources(false, null);

        JsonNode specialist = agent("Scout specialist (FIND_SOURCES)");
        assertThat(specialist.get("specialty").asText()).isEqualTo("FIND_SOURCES");
        assertThat(read(getAs(owner, W + "/agents", workspaceId))).hasSize(11);

        String specialistId = specialist.get("id").asText();
        for (int attempt = 0; attempt < 10 && !agent("Scout specialist (FIND_SOURCES)").get("state").asText().equals("RETIRED"); attempt++) {
            findSources(true, specialistId);
        }

        JsonNode merged = agent("Scout specialist (FIND_SOURCES)");
        String scoutId = agent("Scout").get("id").asText();
        assertThat(merged.get("state").asText()).isEqualTo("RETIRED");
        assertThat(merged.get("mergedInto").asText()).isEqualTo(scoutId);
        Integer leftWithSpecialist = jdbc.queryForObject("select count(*) from agent_actions where agent_id = ?::uuid",
                Integer.class, specialistId);
        assertThat(leftWithSpecialist).isZero();
    }

    /**
     * Eight failing Scout jobs (the Scout is still simulated, so failures can be forced): the second request
     * spawns a Scout specialist, the two share the work, the base Scout falls below 0.35 first and is merged into
     * the specialist, and the specialist, now the last agent that can find sources, is kept although weak too.
     */
    @Test
    void weakAgentsMergeButTheLastOneForATaskIsKept() throws Exception {
        for (int i = 0; i < 8; i++) {
            findSources(true, null);
        }
        JsonNode base = agent("Scout");
        JsonNode specialist = agent("Scout specialist (FIND_SOURCES)");

        assertThat(base.get("state").asText()).isEqualTo("RETIRED");
        assertThat(base.get("mergedInto").asText()).isEqualTo(specialist.get("id").asText());
        assertThat(specialist.get("state").asText()).isEqualTo("IDLE");
        assertThat(specialist.get("score").asDouble()).isLessThan(0.35);
    }

    private void findSources(boolean fail, String agentId) throws Exception {
        Map<String, Object> body = new java.util.HashMap<>(Map.of("taskType", "FIND_SOURCES",
                "payload", Map.of("simulateFailure", fail)));
        if (agentId != null) {
            body.put("agentId", agentId);
        }
        postAs(owner, body, W + "/tasks", workspaceId).andExpect(status().isAccepted());
    }

    private JsonNode agent(String name) throws Exception {
        for (JsonNode agent : read(getAs(owner, W + "/agents", workspaceId))) {
            if (agent.get("name").asText().equals(name)) {
                return agent;
            }
        }
        throw new AssertionError("no agent " + name);
    }
}
