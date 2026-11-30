package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Both Linker strategies on a real map, and how accepting or rejecting their links rates them. */
class LinkerAgentTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        createNode(owner, workspaceId, Map.of("type", "PAPER",
                "title", "Dropout: A Simple Way to Prevent Neural Networks from Overfitting",
                "summary", "Dropout randomly drops units of a neural network during training to prevent overfitting."));
        createNode(owner, workspaceId, Map.of("type", "PAGE", "title", "Understanding dropout regularisation",
                "summary", "Dropout drops neural network units while training, which reduces overfitting."));
        createNode(owner, workspaceId, Map.of("type", "NOTE", "title", "My reading notes",
                "content", "Notes on Dropout: A Simple Way to Prevent Neural Networks from Overfitting."));
        createNode(owner, workspaceId, Map.of("type", "DATASET", "title", "Two moons dataset",
                "summary", "Toy data shaped like two half circles."));
    }

    @Test
    void keywordLinkerSuggestsCitationsAndNeverRepeatsAPair() throws Exception {
        JsonNode first = runLinker("Linker (keywords)");
        assertThat(first.at("/result/strategy").asText()).isEqualTo("keyword");
        assertThat(first.at("/result/suggested")).isNotEmpty();
        assertThat(first.get("reward").isNull()).isTrue();

        JsonNode suggested = read(getAs(owner, W + "/edges?status=SUGGESTED", workspaceId));
        assertThat(suggested).isNotEmpty();
        assertThat(suggested.findValuesAsText("type")).contains("CITES");
        assertThat(suggested.findValuesAsText("createdByAgent")).containsOnly(first.get("agentId").asText());
        assertThat(jdbc.queryForObject("select count(*) from map_events where workspace_id = ? and event_type = 'EDGE_CREATED'"
                + " and actor_agent_id is not null", Integer.class, workspaceId)).isEqualTo(suggested.size());

        JsonNode second = runLinker("Linker (keywords)");
        assertThat(second.at("/result/suggested")).isEmpty();
    }

    @Test
    void embeddingLinkerSuggestsSimilarNodes() throws Exception {
        JsonNode action = runLinker("Linker (embeddings)");

        assertThat(action.at("/result/strategy").asText()).isEqualTo("embedding");
        assertThat(action.at("/result/suggested/0/reason").asText())
                .startsWith(com.researchgraph.support.FakeLlmClient.LINK_REASON)
                .contains("similarity");
        // the embeddings it made are stored for the next run, tagged with the model that made them
        assertThat(jdbc.queryForObject("select count(*) from nodes where workspace_id = ? and embedding_model = 'fake/hashed'",
                Integer.class, workspaceId)).isEqualTo(4);
    }

    @Test
    void acceptEditAndRejectRateTheLinkerPerSuggestion() throws Exception {
        runLinker("Linker (keywords)");
        List<String> edges = new ArrayList<>(read(getAs(owner, W + "/edges?status=SUGGESTED", workspaceId))
                .findValuesAsText("id"));
        assertThat(edges).hasSizeGreaterThanOrEqualTo(3);

        postAs(owner, null, W + "/edges/{e}/accept", workspaceId, edges.get(0)).andExpect(status().isOk());
        assertThat(linkerScore("Linker (keywords)")).isEqualTo(0.6);

        patchAs(owner, Map.of("label", "explains"), W + "/edges/{e}", workspaceId, edges.get(1)).andExpect(status().isOk());
        postAs(owner, null, W + "/edges/{e}/accept", workspaceId, edges.get(1)).andExpect(status().isOk());
        assertThat(linkerScore("Linker (keywords)")).isEqualTo(0.6);

        postAs(owner, null, W + "/edges/{e}/reject", workspaceId, edges.get(2)).andExpect(status().isOk());
        assertThat(linkerScore("Linker (keywords)")).isEqualTo(0.48);
        assertThat(linkerScore("Linker (embeddings)")).isEqualTo(0.5);
    }

    @Test
    void theControllerPicksByScoreForThatTaskType() throws Exception {
        JsonNode first = read(postAs(owner, Map.of("taskType", "SUGGEST_LINKS"), W + "/tasks", workspaceId));
        assertThat(first.get("agentName").asText()).isEqualTo("Linker (embeddings)");

        for (String edge : read(getAs(owner, W + "/edges?status=SUGGESTED", workspaceId)).findValuesAsText("id")) {
            postAs(owner, null, W + "/edges/{e}/reject", workspaceId, edge).andExpect(status().isOk());
        }
        assertThat(linkerScore("Linker (embeddings)")).isLessThan(0.5);

        postAs(owner, Map.of("taskType", "SUGGEST_LINKS"), W + "/tasks", workspaceId)
                .andExpect(jsonPath("$.agentName").value("Linker (keywords)"));
    }

    private JsonNode runLinker(String name) throws Exception {
        String agentId = null;
        for (JsonNode agent : read(getAs(owner, W + "/agents", workspaceId))) {
            if (agent.get("name").asText().equals(name)) {
                agentId = agent.get("id").asText();
            }
        }
        String actionId = read(postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "agentId", agentId), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted())).get("id").asText();
        return read(getAs(owner, W + "/actions/{a}", workspaceId, actionId).andExpect(jsonPath("$.status").value("DONE")));
    }

    private double linkerScore(String name) {
        Double score = jdbc.queryForObject("""
                select round(s.score::numeric, 6) from agent_task_scores s join agents a on a.id = s.agent_id
                where a.workspace_id = ? and a.name = ? and s.task_type = 'SUGGEST_LINKS'
                """, Double.class, workspaceId, name);
        return score == null ? Double.NaN : score;
    }
}
