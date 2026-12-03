package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import com.researchgraph.support.FakeLlmClient;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The experiment loop through the API, with the fake runner and fake model. Agent jobs run inline. */
class ExperimentApiTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void planRunsAfterApprovalAndBecomesAResultWithACard() throws Exception {
        UUID paper = createNode(owner, workspaceId, "Dropout paper");
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of("sourceNodeId", paper));

        assertThat(experiment.get("template").asText()).isEqualTo("dropout_two_moons");
        assertThat(experiment.get("plan").asText()).contains("Dropout on two-moons");
        assertThat(experiment.get("params").get("hidden_units").asInt()).isEqualTo(128);
        assertThat(texts(experiment.get("packages"))).containsExactly("numpy", "scikit-learn");
        assertThat(experiment.get("runs")).hasSize(1);
        assertThat(experiment.get("runs").get(0).get("status").asText()).isEqualTo("QUEUED");
        assertThat(experiment.get("card").get("status").asText()).isEqualTo("NO_SUCCESSFUL_RUN");
        String runAction = runActionId(experiment);
        getAs(owner, W + "/actions/{a}", workspaceId, runAction)
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.payload.script").value(org.hamcrest.Matchers.containsString("make_moons")))
                .andExpect(jsonPath("$.payload.packages.numpy").value("2.2.6"));
        assertThat(runnerFake.requests).isEmpty();

        approve(runAction);

        JsonNode done = experiment(experiment);
        JsonNode run = done.get("runs").get(0);
        assertThat(run.get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(run.get("metrics").get("test_accuracy").asDouble()).isEqualTo(0.83);
        assertThat(done.get("card").get("status").asText()).isEqualTo("COMPARED");
        assertThat(done.get("card").get("verdict").asText()).isEqualTo("REPRODUCED");
        assertThat(done.get("card").get("explanation").asText()).isEqualTo(FakeLlmClient.CRITIC_ANSWER);
        assertThat(done.get("card").get("environment").get("python").asText()).isEqualTo("3.11.13");
        assertThat(done.get("card").get("seed").asInt()).isZero();

        String resultNode = run.get("resultNodeId").asText();
        getAs(owner, W + "/nodes/{n}", workspaceId, resultNode)
                .andExpect(jsonPath("$.type").value("RESULT"))
                .andExpect(jsonPath("$.title").value("Result: Dropout on two-moons (run 1)"));
        assertThat(jdbc.queryForObject("select count(*) from edges where source_id = ? and target_id = ? "
                + "and type = 'PRODUCED' and status = 'ACCEPTED'", Integer.class, paper, UUID.fromString(resultNode)))
                .isEqualTo(1);
        getAs(owner, W + "/runs/{r}", workspaceId, run.get("id").asText())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logs").value(org.hamcrest.Matchers.containsString("done")))
                .andExpect(jsonPath("$.environment.packages.numpy").value("2.2.6"));
        getAs(owner, W + "/memory", workspaceId)
                .andExpect(jsonPath("$[0].outcome").value("SUCCESS"))
                .andExpect(jsonPath("$[0].nodeId").value(resultNode));
    }

    @Test
    void plannerTakesCheckedSettingsFromTheQuestionAndGivenSettingsWin() throws Exception {
        llm.plannerAnswer = "Sure: {\"dropout\": 0.0, \"epochs\": 99999, \"colour\": 3, \"hidden_units\": 64}";

        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of(
                "question", "What happens without dropout and with a smaller network?",
                "params", Map.of("hidden_units", 32)));

        JsonNode params = experiment.get("params");
        assertThat(params.get("dropout").asDouble()).isEqualTo(0.0);
        assertThat(params.get("epochs").asInt()).isEqualTo(400);
        assertThat(params.get("hidden_units").asInt()).isEqualTo(32);
        assertThat(params.has("colour")).isFalse();
    }

    @Test
    void badInputIsRefused() throws Exception {
        String path = W + "/experiments";
        postAs(owner, Map.of("title", "x", "template", "dropout_two_moons", "script", "print(1)"), path, workspaceId)
                .andExpect(status().isBadRequest());
        postAs(owner, Map.of("title", "x", "template", "nope"), path, workspaceId)
                .andExpect(status().isBadRequest());
        postAs(owner, Map.of("title", "x", "template", "dropout_two_moons", "params", Map.of("dropout", 2)), path,
                workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("dropout must be a number")));
        postAs(owner, Map.of("title", "x", "reportedMetrics", Map.of("accuracy", "high")), path, workspaceId)
                .andExpect(status().isBadRequest());
        UUID elsewhere = createNode(owner, createWorkspace(owner), "Elsewhere");
        postAs(owner, Map.of("title", "x", "sourceNodeId", elsewhere), path, workspaceId)
                .andExpect(status().isNotFound());
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        postAs(viewer, Map.of("title", "x"), path, workspaceId).andExpect(status().isForbidden());
        getAs(viewer, path, workspaceId).andExpect(status().isOk());
        getAs(register(), path, workspaceId).andExpect(status().isForbidden());
        postAs(owner, Map.of("taskType", "RUN_EXPERIMENT"), W + "/tasks", workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("RUN_EXPERIMENT needs payload.runId"));
    }

    @Test
    void missingPackageIsFixedFromThePlaybookAndTheFixIsSaved() throws Exception {
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.fail("Traceback (most recent call last):\n  File \"/tmp/run/script.py\", line 3\n"
                + "ModuleNotFoundError: No module named 'scipy'");
        approve(runActionId(experiment));

        JsonNode fixAction = waiting("FIX_ERROR");
        assertThat(fixAction.get("payload").get("errorClass").asText()).isEqualTo("MISSING_PACKAGE");
        assertThat(fixAction.get("payload").get("signature").asText()).isEqualTo("No module named scipy");
        assertThat(fixAction.get("payload").get("proposal").get("steps").get(0).get("package").asText())
                .isEqualTo("scipy");
        approve(fixAction.get("id").asText());

        JsonNode done = experiment(experiment);
        JsonNode first = done.get("runs").get(0);
        JsonNode retry = done.get("runs").get(1);
        assertThat(first.get("status").asText()).isEqualTo("FAILED");
        assertThat(first.get("errorClass").asText()).isEqualTo("MISSING_PACKAGE");
        assertThat(retry.get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(retry.get("attempt").asInt()).isEqualTo(2);
        assertThat(retry.get("parentRunId").asText()).isEqualTo(first.get("id").asText());
        assertThat(runnerFake.requests.get(1).packages()).contains("scipy");
        assertThat(done.get("card").get("fixesUsed")).hasSize(1);

        String fixId = retry.get("fixId").asText();
        getAs(owner, "/api/v1/fixes/{f}", fixId)
                .andExpect(jsonPath("$.fix.timesUsed").value(1))
                .andExpect(jsonPath("$.fix.timesSucceeded").value(1))
                .andExpect(jsonPath("$.usedIn[0].runId").value(retry.get("id").asText()));
        getAs(register(), "/api/v1/fixes/{f}", fixId)
                .andExpect(jsonPath("$.fix.id").value(fixId))
                .andExpect(jsonPath("$.usedIn.length()").value(0));
        assertThat(texts(read(getAs(owner, W + "/memory", workspaceId)), "outcome"))
                .containsExactlyInAnyOrder("FIX", "SUCCESS", "FAILURE");
    }

    @Test
    void aFixThatWorkedIsReusedAndSkipsTheQueueOnlyWhenTheOwnerAllowsIt() throws Exception {
        String error = "ModuleNotFoundError: No module named 'matplotlib.pyplot'";
        JsonNode first = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.fail(error);
        approve(runActionId(first));
        approve(waiting("FIX_ERROR").get("id").asText());
        assertThat(experiment(first).get("runs").get(1).get("status").asText()).isEqualTo("SUCCEEDED");

        JsonNode second = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.fail(error);
        approve(runActionId(second));
        JsonNode known = waiting("FIX_ERROR");
        assertThat(known.get("payload").has("knownFixId")).isTrue();
        postAs(owner, null, W + "/actions/{a}/reject", workspaceId, known.get("id").asText()).andExpect(status().isOk());

        patchAs(owner, Map.of("settings", Map.of("autoApplyKnownFixes", true)), W, workspaceId).andExpect(status().isOk());
        JsonNode third = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.fail(error);
        approve(runActionId(third));

        JsonNode runs = experiment(third).get("runs");
        assertThat(runs).hasSize(2);
        assertThat(runs.get(1).get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(waitingOfType("FIX_ERROR")).isEmpty();
        getAs(owner, "/api/v1/fixes/{f}", runs.get(1).get("fixId").asText())
                .andExpect(jsonPath("$.fix.timesSucceeded").value(2))
                .andExpect(jsonPath("$.fix.timesUsed").value(2));
    }

    @Test
    void retriesStopAfterThreeAttempts() throws Exception {
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.timeOut();
        runnerFake.timeOut();
        runnerFake.timeOut();
        approve(runActionId(experiment));
        approve(waiting("FIX_ERROR").get("id").asText());
        approve(waiting("FIX_ERROR").get("id").asText());

        JsonNode runs = experiment(experiment).get("runs");
        assertThat(runs).hasSize(3);
        assertThat(texts(runs, "status")).containsOnly("FAILED");
        assertThat(texts(runs, "errorClass")).containsOnly("TIMEOUT");
        assertThat(runs.get(1).get("params").get("epochs").asInt()).isEqualTo(100);
        assertThat(waitingOfType("FIX_ERROR")).isEmpty();
    }

    @Test
    void aFixThatEditsTheScriptWaitsForApprovalBeforeItRuns() throws Exception {
        JsonNode created = read(postAs(owner, Map.of("title", "My script",
                        "script", "import numpy as np\nx = np.float(1)\n"), W + "/experiments", workspaceId)
                .andExpect(status().isCreated()));
        JsonNode experiment = experiment(created);
        assertThat(experiment.get("template").isNull()).isTrue();
        assertThat(texts(experiment.get("packages"))).containsExactly("numpy");
        runnerFake.fail("AttributeError: module 'numpy' has no attribute 'float'");
        approve(runActionId(experiment));
        approve(waiting("FIX_ERROR").get("id").asText());

        JsonNode retryAction = waiting("RUN_EXPERIMENT");
        JsonNode runs = experiment(experiment).get("runs");
        assertThat(runs.get(1).get("status").asText()).isEqualTo("QUEUED");
        approve(retryAction.get("id").asText());

        assertThat(runnerFake.requests.get(1).script()).contains("x = float(1)").doesNotContain("np.float");
        assertThat(experiment(experiment).get("runs").get(1).get("status").asText()).isEqualTo("SUCCEEDED");
    }

    @Test
    void whatIfAndRerunsSkipApprovalForAnApprovedScriptAndSuggestionsSkipWhatWasTried() throws Exception {
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of());
        String xid = experiment.get("id").asText();
        postAs(owner, Map.of("params", Map.of("dropout", 0.0)), W + "/experiments/{x}/what-if", workspaceId, xid)
                .andExpect(status().isConflict());
        approve(runActionId(experiment));

        JsonNode whatIf = read(postAs(owner, Map.of("params", Map.of("dropout", 0.0), "note", "no dropout"),
                W + "/experiments/{x}/what-if", workspaceId, xid).andExpect(status().isAccepted()));
        assertThat(whatIf.get("waitsForApproval").asBoolean()).isFalse();
        getAs(owner, W + "/runs/{r}", workspaceId, whatIf.get("runId").asText())
                .andExpect(jsonPath("$.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.params.dropout").value(0.0))
                .andExpect(jsonPath("$.parentRunId").value(experiment(experiment).get("runs").get(0).get("id").asText()));
        postAs(owner, Map.of("params", Map.of("dropout", 5)), W + "/experiments/{x}/what-if", workspaceId, xid)
                .andExpect(status().isBadRequest());
        postAs(owner, Map.of("params", Map.of()), W + "/experiments/{x}/what-if", workspaceId, xid)
                .andExpect(status().isBadRequest());
        postAs(owner, Map.of("params", Map.of("seed", 7)), W + "/experiments/{x}/runs", workspaceId, xid)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.waitsForApproval").value(false))
                .andExpect(jsonPath("$.params.seed").value(7));

        JsonNode suggestions = read(getAs(owner, W + "/experiments/{x}/suggestions", workspaceId, xid));
        assertThat(suggestions.get(0).get("kind").asText()).isEqualTo("seeds");
        assertThat(suggestions.get(0).get("changes").get("seed").asInt()).isEqualTo(8);
        List<Double> dropouts = new ArrayList<>();
        suggestions.forEach(s -> dropouts.add(s.get("params").get("dropout").asDouble()));
        assertThat(suggestions).allSatisfy(s -> assertThat(s.get("reason").asText()).isNotBlank());
        assertThat(texts(suggestions, "kind")).contains("sweep");
        // dropout 0.0 with seed 0 already ran, so it is not suggested again
        suggestions.forEach(s -> assertThat(s.get("params").get("dropout").asDouble() == 0.0
                && s.get("params").get("seed").asInt() == 0).isFalse());
    }

    @Test
    void rejectingARunCancelsItAndARunnerOutageMakesNoRun() throws Exception {
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of());
        postAs(owner, null, W + "/actions/{a}/reject", workspaceId, runActionId(experiment)).andExpect(status().isOk());
        assertThat(experiment(experiment).get("runs").get(0).get("status").asText()).isEqualTo("CANCELLED");

        runnerFake.unavailable = true;
        JsonNode offline = plannedExperiment(owner, workspaceId, Map.of());
        assertThat(offline.get("runs")).isEmpty();
        JsonNode setup = read(getAs(owner, W + "/actions", workspaceId)).get(0);
        assertThat(setup.get("taskType").asText()).isEqualTo("SETUP_ENV");
        assertThat(setup.get("status").asText()).isEqualTo("FAILED");
        assertThat(setup.get("reward").isNull()).isTrue();
    }

    @Test
    void onlyTheOwnerChangesSettings() throws Exception {
        TestUser editor = register();
        addMember(owner, workspaceId, editor, "EDITOR");

        patchAs(editor, Map.of("settings", Map.of("autoApplyKnownFixes", true)), W, workspaceId)
                .andExpect(status().isForbidden());
        patchAs(editor, Map.of("name", "Renamed"), W, workspaceId).andExpect(status().isOk());
        patchAs(owner, Map.of("settings", Map.of("autoApplyKnownFixes", true)), W, workspaceId)
                .andExpect(jsonPath("$.settings.autoApplyKnownFixes").value(true));
    }

    @Test
    void memoryAndFixesFollowWorkspaceAccess() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        getAs(viewer, W + "/memory?outcome=FAILURE", workspaceId).andExpect(status().isOk());
        getAs(register(), W + "/memory", workspaceId).andExpect(status().isForbidden());
        getAs(owner, "/api/v1/fixes/{f}", UUID.randomUUID()).andExpect(status().isNotFound());
        getAs(owner, "/api/v1/fixes?errorClass=TIMEOUT").andExpect(status().isOk());
        getAs(owner, "/api/v1/experiment-templates")
                .andExpect(jsonPath("$[0].name").value("dropout_two_moons"))
                .andExpect(jsonPath("$[0].params[0].name").value("dropout"));
    }

    @Test
    void theDropoutSampleLoadsNodesAndAnExperiment() throws Exception {
        JsonNode sample = read(postAs(owner, null, W + "/samples/dropout-two-moons", workspaceId)
                .andExpect(status().isCreated()));
        assertThat(sample.get("nodeIds")).hasSize(3);
        JsonNode experiment = experiment(sample.get("experiment"));
        assertThat(experiment.get("sourceNodeId").asText()).isEqualTo(sample.get("nodeIds").get(0).asText());
        assertThat(experiment.get("reportedMetrics").get("test_loss").asDouble()).isEqualTo(1.0347);
        assertThat(experiment.get("runs").get(0).get("status").asText()).isEqualTo("QUEUED");
        getAs(owner, W + "/nodes", workspaceId).andExpect(jsonPath("$.length()").value(3));
    }

    private void approve(String actionId) throws Exception {
        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, actionId).andExpect(status().isOk());
    }

    private JsonNode experiment(JsonNode experiment) throws Exception {
        return read(getAs(owner, W + "/experiments/{x}", workspaceId, experiment.get("id").asText())
                .andExpect(status().isOk()));
    }

    private JsonNode waiting(String taskType) throws Exception {
        List<JsonNode> found = waitingOfType(taskType);
        assertThat(found).as("waiting " + taskType).hasSize(1);
        return found.get(0);
    }

    private List<JsonNode> waitingOfType(String taskType) throws Exception {
        List<JsonNode> found = new ArrayList<>();
        read(getAs(owner, W + "/actions?status=WAITING_APPROVAL", workspaceId)).forEach(action -> {
            if (action.get("taskType").asText().equals(taskType)) {
                found.add(action);
            }
        });
        return found;
    }

    private static List<String> texts(JsonNode array) {
        List<String> texts = new ArrayList<>();
        array.forEach(item -> texts.add(item.asText()));
        return texts;
    }

    private static List<String> texts(JsonNode array, String field) {
        List<String> texts = new ArrayList<>();
        array.forEach(item -> texts.add(item.get(field).asText()));
        return texts;
    }
}
