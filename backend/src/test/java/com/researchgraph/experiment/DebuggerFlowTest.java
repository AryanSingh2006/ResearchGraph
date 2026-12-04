package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The Debugger's other fix sources and its refusals; the playbook and library paths are in ExperimentApiTest. */
class DebuggerFlowTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void anErrorThePlaybookDoesNotKnowIsFixedWithCheckedSettingsFromTheModel() throws Exception {
        JsonNode experiment = failedOnce(oddError());
        llm.debuggerAnswer = "{\"settings\": {\"learning_rate\": 0.001, \"colour\": 3, \"epochs\": 400},"
                + " \"description\": \"Use a smaller step size.\"}";

        JsonNode fix = approve(waiting("FIX_ERROR"));

        assertThat(fix.get("status").asText()).isEqualTo("DONE");
        assertThat(fix.at("/result/source").asText()).isEqualTo("model");
        assertThat(fix.at("/result/description").asText()).isEqualTo("Use a smaller step size.");
        // unknown names are dropped and a value equal to the current one is no change
        assertThat(fix.at("/result/steps").size()).isEqualTo(1);
        JsonNode retry = experiment(experiment).get("runs").get(1);
        assertThat(retry.at("/params/learning_rate").asDouble()).isEqualTo(0.001);
        assertThat(retry.get("status").asText()).isEqualTo("SUCCEEDED");
    }

    @Test
    void withoutAUsefulAnswerTheFixFailsAndNoRetryIsMade() throws Exception {
        JsonNode experiment = failedOnce(oddError());
        llm.debuggerAnswer = "{\"settings\": {\"colour\": 3}}";

        JsonNode fix = approve(waiting("FIX_ERROR"));

        assertThat(fix.get("status").asText()).isEqualTo("FAILED");
        assertThat(fix.at("/result/reason").asText()).startsWith("No fix found for CONFIG_ERROR");
        assertThat(experiment(experiment).get("runs")).hasSize(1);
    }

    @Test
    void stepsGivenWhenRedirectingWinOverEveryOtherSource() throws Exception {
        JsonNode experiment = failedOnce("ModuleNotFoundError: No module named '" + word() + "'");
        String fixId = waiting("FIX_ERROR").get("id").asText();

        postAs(owner, Map.of("instructions", "Fewer epochs instead",
                        "payload", Map.of("steps", List.of(Map.of("action", "set_param", "name", "epochs", "value", 50)))),
                W + "/actions/{a}/redirect", workspaceId, fixId)
                .andExpect(status().isOk());
        JsonNode fix = approve(read(getAs(owner, W + "/actions/{a}", workspaceId, fixId)));

        assertThat(fix.at("/result/source").asText()).isEqualTo("person");
        assertThat(fix.at("/result/description").asText()).isEqualTo("Fewer epochs instead");
        JsonNode retry = experiment(experiment).get("runs").get(1);
        assertThat(retry.at("/params/epochs").asInt()).isEqualTo(50);
    }

    @Test
    void stepsThatCannotBeAppliedFailTheFix() throws Exception {
        failedOnce(oddError());
        String fixId = waiting("FIX_ERROR").get("id").asText();
        postAs(owner, Map.of("instructions", "Install something odd",
                        "payload", Map.of("steps", List.of(Map.of("action", "add_package", "package", "not-allowed-pkg")))),
                W + "/actions/{a}/redirect", workspaceId, fixId)
                .andExpect(status().isOk());

        JsonNode fix = approve(read(getAs(owner, W + "/actions/{a}", workspaceId, fixId)));

        assertThat(fix.get("status").asText()).isEqualTo("FAILED");
        assertThat(fix.at("/result/reason").asText()).startsWith("The fix cannot be applied");
    }

    @Test
    void aRunnerOutageWhileFixingIsNotTheDebuggersFault() throws Exception {
        failedOnce(oddError());
        runnerFake.unavailable = true;

        JsonNode fix = approve(waiting("FIX_ERROR"));

        assertThat(fix.get("status").asText()).isEqualTo("FAILED");
        assertThat(fix.at("/result/infrastructure").asBoolean()).isTrue();
        assertThat(fix.get("reward").isNull()).isTrue();
    }

    /**
     * The Fix Library is shared by all workspaces, so every test needs an error of its own or it finds the fix
     * another test saved. Letters only, because numbers are masked out of the error signature.
     */
    private static String oddError() {
        return "ValueError: option " + word() + " is not understood";
    }

    private static String word() {
        return UUID.randomUUID().toString().replaceAll("[^a-f]", "");
    }

    private JsonNode failedOnce(String stderr) throws Exception {
        JsonNode experiment = plannedExperiment(owner, workspaceId, Map.of());
        runnerFake.fail(stderr);
        approve(read(getAs(owner, W + "/actions/{a}", workspaceId, runActionId(experiment))));
        return experiment;
    }

    /** Approves, then returns the action as it is afterwards (jobs run inline, so it has finished). */
    private JsonNode approve(JsonNode action) throws Exception {
        String id = action.get("id").asText();
        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, id).andExpect(status().isOk());
        return read(getAs(owner, W + "/actions/{a}", workspaceId, id));
    }

    private JsonNode experiment(JsonNode experiment) throws Exception {
        return read(getAs(owner, W + "/experiments/{x}", workspaceId, experiment.get("id").asText()));
    }

    private JsonNode waiting(String taskType) throws Exception {
        List<JsonNode> found = new ArrayList<>();
        read(getAs(owner, W + "/actions?status=WAITING_APPROVAL", workspaceId)).forEach(action -> {
            if (action.get("taskType").asText().equals(taskType)) {
                found.add(action);
            }
        });
        assertThat(found).as("waiting " + taskType).hasSize(1);
        return found.get(0);
    }
}
