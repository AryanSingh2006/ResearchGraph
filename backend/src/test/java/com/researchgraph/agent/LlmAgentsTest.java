package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.experiment.Experiment;
import com.researchgraph.experiment.ExperimentRepository;
import com.researchgraph.experiment.ExperimentRun;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.experiment.RunStatus;
import com.researchgraph.support.ApiTestBase;
import com.researchgraph.support.FakeLlmClient;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Reader, Librarian and Critic with the fake model; the Linkers are covered in LinkerAgentTest. */
class LlmAgentsTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    @Autowired
    private ExperimentRepository experimentRepository;

    @Autowired
    private ExperimentRunRepository runRepository;

    private TestUser owner;
    private UUID workspaceId;
    private HttpServer site;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        site = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        site.createContext("/dropout", exchange -> {
            byte[] body = "<html><head><title>Dropout</title></head><body><article>Dropout drops units while training."
                    .concat(" It reduces overfitting.</article></body></html>").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        site.start();
    }

    @AfterEach
    void stopSite() {
        site.stop(0);
    }

    @Test
    void readerFetchesTheLinkStoresTheTextAndSummarises() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAGE", "title", "Dropout explained",
                "url", "http://127.0.0.1:" + site.getAddress().getPort() + "/dropout"));

        JsonNode action = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(action.get("status").asText()).isEqualTo("DONE");
        assertThat(action.at("/result/summarised/0/fetched").asBoolean()).isTrue();
        getAs(owner, W + "/nodes/{n}", workspaceId, node)
                .andExpect(jsonPath("$.summary").value("Summary of Dropout explained."))
                .andExpect(jsonPath("$.content").value("Dropout drops units while training. It reduces overfitting."))
                .andExpect(jsonPath("$.metadata.fetched.contentType").value("text/html"));
        assertThat(llm.prompts).anySatisfy(prompt -> assertThat(prompt).contains("<document>")
                .contains("Dropout drops units while training."));
    }

    @Test
    void readerKeepsAnExistingSummaryUnlessToldToOverwrite() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout",
                "summary", "Written by me", "content", "Some text."));

        JsonNode kept = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));
        assertThat(kept.get("status").asText()).isEqualTo("FAILED");
        assertThat(kept.get("reward").isNull()).isTrue();
        assertThat(kept.at("/result/skipped/0/reason").asText()).isEqualTo("It already has a summary");

        runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node), "payload", Map.of("overwrite", true)));
        getAs(owner, W + "/nodes/{n}", workspaceId, node).andExpect(jsonPath("$.summary").value("Summary of Dropout."));
    }

    @Test
    void longTextIsReadInChunksThenCombined() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Long paper",
                "content", "Dropout drops units at random during training. ".repeat(400)));

        JsonNode action = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(action.at("/result/summarised/0/chunks").asInt()).isGreaterThan(1);
        assertThat(action.at("/result/summarised/0/fromAbstract").asBoolean()).isFalse();
        assertThat(llm.prompts).anySatisfy(prompt -> assertThat(prompt).startsWith("Text 1 of"));
        getAs(owner, W + "/nodes/{n}", workspaceId, node)
                .andExpect(jsonPath("$.summary").value("Combined summary of the notes."));
    }

    @Test
    void anAbstractIsSummarisedInOneCallWithoutTheRest() throws Exception {
        String abstractText = "Graph neural networks are models that learn functions over graphs. They have been used "
                + "to discover new antibiotics, find drug-repurposing candidates and model physical systems.";
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "GNN primer",
                "content", "TL;DR\nA primer on GNNs.\n\nAbstract\n" + abstractText + "\n\nIntroduction\n"
                        + "Graphs are everywhere. ".repeat(600) + "\n\nReferences\n1. Xu, K. How powerful are GNNs?"));

        JsonNode action = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(action.at("/result/summarised/0/fromAbstract").asBoolean()).isTrue();
        assertThat(llm.prompts).singleElement().asString()
                .contains("Abstract:", abstractText)
                .doesNotContain("Graphs are everywhere", "How powerful");
        getAs(owner, W + "/nodes/{n}", workspaceId, node).andExpect(jsonPath("$.summary").value("Summary of GNN primer."));
    }

    @Test
    void theReferenceListIsNotSummarised() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Long paper",
                "content", "Dropout drops units at random during training. ".repeat(400)
                        + "\n\nReferences\n" + "1. Xu, K. Subgraph isomorphism counting. 2019.\n".repeat(200)));

        runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(llm.prompts).isNotEmpty().noneSatisfy(prompt -> assertThat(prompt).contains("isomorphism"));
    }

    @Test
    void anAbstractFromThePageMarkupIsUsedAndKept() throws Exception {
        String abstractText = "Dropout prevents co-adaptation of hidden units by dropping them at random during "
                + "training, which reduces overfitting on vision, speech and text benchmarks.";
        site.createContext("/paper", exchange -> {
            byte[] body = ("<html><head><title>Dropout paper</title><meta name=\"citation_abstract\" content=\""
                    + abstractText + "\"></head><body><article><p>Body text about dropout.</p>"
                    + "<section id=\"references\"><h2>References</h2><p>Hinton, G. Old paper.</p></section>"
                    + "</article></body></html>").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout",
                "url", "http://127.0.0.1:" + site.getAddress().getPort() + "/paper"));

        JsonNode action = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(action.at("/result/summarised/0/fromAbstract").asBoolean()).isTrue();
        assertThat(llm.prompts).singleElement().asString().contains(abstractText);
        getAs(owner, W + "/nodes/{n}", workspaceId, node)
                .andExpect(jsonPath("$.metadata.abstract").value(abstractText))
                .andExpect(jsonPath("$.content").value("Body text about dropout."));

        // summarising again uses the kept abstract, not the stored body
        llm.prompts.clear();
        runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node), "payload", Map.of("overwrite", true)));
        assertThat(llm.prompts).singleElement().asString().contains(abstractText);
    }

    @Test
    void modelDownFailsTheJobWithoutPunishingTheAgent() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout", "content", "Text."));
        llm.unavailable = true;

        JsonNode action = runTask(Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)));

        assertThat(action.get("status").asText()).isEqualTo("FAILED");
        assertThat(action.get("reward").isNull()).isTrue();
        assertThat(action.at("/result/infrastructure").asBoolean()).isTrue();
        assertThat(score("Reader", "SUMMARISE")).isEqualTo(0.5);
        getAs(owner, "/api/v1/llm/status").andExpect(jsonPath("$.reachable").value(false));
    }

    @Test
    void librarianGroupsSimilarNodesIntoNamedTopicsAndLeavesManualTopicsAlone() throws Exception {
        UUID manualTopic = createId(owner, Map.of("name", "My own group"), W + "/topics", workspaceId);
        UUID manual = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout neural network training",
                "topicId", manualTopic));
        for (String title : List.of("Dropout neural network training", "Dropout training of neural network models",
                "Neural network dropout training regularisation")) {
            createNode(owner, workspaceId, Map.of("type", "PAGE", "title", title));
        }
        for (String title : List.of("Two moons toy dataset shapes", "Two moons dataset shapes for toy tests")) {
            createNode(owner, workspaceId, Map.of("type", "DATASET", "title", title));
        }

        JsonNode action = runTask(Map.of("taskType", "CLUSTER"));

        assertThat(action.get("status").asText()).isEqualTo("DONE");
        assertThat(action.at("/result/topics").size()).isEqualTo(2);
        // names come from the model's answer, cleaned of quotes, "Topic:" and the full stop
        assertThat(action.at("/result/topics").findValuesAsText("name"))
                .contains("Two studies")
                .allSatisfy(name -> assertThat(name).endsWith("studies").doesNotContain("\"", ":", "."));
        getAs(owner, W + "/nodes/{n}", workspaceId, manual).andExpect(jsonPath("$.topicId").value(manualTopic.toString()));
        getAs(owner, W + "/topics", workspaceId).andExpect(jsonPath("$.length()").value(3));
        assertThat(jdbc.queryForObject("select count(*) from map_events where workspace_id = ? and event_type = 'TOPIC_CREATED'"
                + " and actor_agent_id is not null", Integer.class, workspaceId)).isEqualTo(2);

        JsonNode again = runTask(Map.of("taskType", "CLUSTER"));
        assertThat(again.get("status").asText()).isEqualTo("FAILED");
        assertThat(again.get("reward").isNull()).isTrue();
    }

    @Test
    void criticComparesNumbersFromThePayload() throws Exception {
        JsonNode action = runTask(Map.of("taskType", "COMPARE_RESULTS", "payload", Map.of(
                "reported", Map.of("accuracy", 0.95, "error", 0.05),
                "obtained", Map.of("accuracy", 0.94, "error", 0.08),
                "context", "Dropout MLP on two moons")));

        assertThat(action.get("status").asText()).isEqualTo("DONE");
        assertThat(action.at("/result/verdict").asText()).isEqualTo("PARTLY_REPRODUCED");
        assertThat(action.at("/result/metrics/0/withinTolerance").asBoolean()).isTrue();
        assertThat(action.at("/result/explanation").asText()).isEqualTo(FakeLlmClient.CRITIC_ANSWER);
        assertThat(llm.prompts).anySatisfy(prompt -> assertThat(prompt).contains("accuracy: reported 0.95, obtained 0.94"));
    }

    @Test
    void criticComparesAnExperimentWithItsLatestSuccessfulRun() throws Exception {
        Experiment experiment = new Experiment();
        experiment.setWorkspaceId(workspaceId);
        experiment.setTitle("Dropout on two moons");
        experiment.setReportedMetrics(Map.of("testError", 0.05));
        experimentRepository.saveAndFlush(experiment);
        ExperimentRun run = new ExperimentRun();
        run.setExperimentId(experiment.getId());
        run.setStatus(RunStatus.SUCCEEDED);
        run.setMetrics(Map.of("testError", 0.051));
        runRepository.saveAndFlush(run);

        JsonNode action = runTask(Map.of("taskType", "COMPARE_RESULTS",
                "payload", Map.of("experimentId", experiment.getId().toString())));

        assertThat(action.at("/result/verdict").asText()).isEqualTo("REPRODUCED");
        assertThat(action.at("/result/runId").asText()).isEqualTo(run.getId().toString());
    }

    @Test
    void criticNeedsSomethingToCompare() throws Exception {
        postAs(owner, Map.of("taskType", "COMPARE_RESULTS"), W + "/tasks", workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(
                        "COMPARE_RESULTS needs payload.experimentId, or payload.reported and payload.obtained metrics"));
        postAs(owner, Map.of("taskType", "COMPARE_RESULTS", "payload", Map.of("experimentId", UUID.randomUUID().toString())),
                W + "/tasks", workspaceId).andExpect(status().isNotFound());
    }

    @Test
    void llmStatusNeedsLogin() throws Exception {
        getAs(owner, "/api/v1/llm/status")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("fake"))
                .andExpect(jsonPath("$.reachable").value(true));
        getAs(null, "/api/v1/llm/status").andExpect(status().isUnauthorized());
    }

    private JsonNode runTask(Map<String, Object> body) throws Exception {
        String id = read(postAs(owner, body, W + "/tasks", workspaceId).andExpect(status().isAccepted())).get("id").asText();
        return read(getAs(owner, W + "/actions/{a}", workspaceId, id));
    }

    private double score(String agentName, String taskType) {
        Double score = jdbc.queryForObject("""
                select round(s.score::numeric, 6) from agent_task_scores s join agents a on a.id = s.agent_id
                where a.workspace_id = ? and a.name = ? and s.task_type = ?
                """, Double.class, workspaceId, agentName, taskType);
        return score == null ? Double.NaN : score;
    }
}
