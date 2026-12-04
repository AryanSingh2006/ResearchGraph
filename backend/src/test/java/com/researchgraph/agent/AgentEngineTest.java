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

/** The engine through the API. Jobs run inline right after commit, so results are there when the call returns. */
class AgentEngineTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/{id}";

    private TestUser owner;
    private UUID workspaceId;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
    }

    @Test
    void newWorkspaceGetsTheTeam() throws Exception {
        getAs(owner, W + "/agents", workspaceId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(10))
                .andExpect(jsonPath("$[?(@.role == 'LINKER')].strategy")
                        .value(org.hamcrest.Matchers.containsInAnyOrder("embedding", "keyword")))
                .andExpect(jsonPath("$[?(@.role == 'READER')].taskScores[0].taskType").value("SUMMARISE"))
                .andExpect(jsonPath("$[0].state").value("IDLE"))
                .andExpect(jsonPath("$[0].score").value(0.5));
    }

    @Test
    void readerSummarisesAndIsRewarded() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout",
                "content", "Dropout prevents overfitting. It drops units at random. It works well. Extra detail here."));

        JsonNode action = read(postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.agentName").value("Reader"))
                .andExpect(jsonPath("$.summary").value("Reader: summarise 1 node")));

        getAs(owner, W + "/actions/{a}", workspaceId, action.get("id").asText())
                .andExpect(jsonPath("$.status").value("DONE"))
                .andExpect(jsonPath("$.reward").value(1.0))
                .andExpect(jsonPath("$.result.summarised[0].nodeId").value(node.toString()));
        getAs(owner, W + "/nodes/{n}", workspaceId, node)
                .andExpect(jsonPath("$.summary").value("Summary of Dropout."));
        assertThat(jdbc.queryForMap(
                "select actor_user_id, actor_agent_id from map_events where entity_id = ? and event_type = 'NODE_UPDATED'", node))
                .containsEntry("actor_user_id", null)
                .containsEntry("actor_agent_id", UUID.fromString(action.get("agentId").asText()));
        assertThat(taskScore("Reader", "SUMMARISE")).isEqualTo(0.6);
    }

    @Test
    void taskInputIsChecked() throws Exception {
        UUID elsewhere = createNode(owner, createWorkspace(owner), "Elsewhere");

        postAs(owner, Map.of("taskType", "SUMMARISE"), W + "/tasks", workspaceId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("SUMMARISE needs at least one node in nodeIds"));
        postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(elsewhere)), W + "/tasks", workspaceId)
                .andExpect(status().isNotFound());
        postAs(owner, Map.of("taskType", "DANCE"), W + "/tasks", workspaceId).andExpect(status().isBadRequest());
    }

    @Test
    void aNodeIsNotSummarisedTwiceAtTheSameTime() throws Exception {
        UUID node = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout", "content", "Dropout text."));
        UUID other = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Batch norm", "content", "BN text."));
        String first = read(postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)), W + "/tasks",
                workspaceId)).get("id").asText();
        // jobs finish inline in tests, so put the first one back to "still running"
        jdbc.update("update agent_actions set status = 'RUNNING' where id = ?", UUID.fromString(first));

        postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(other, node)), W + "/tasks", workspaceId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Already summarising \"Dropout\". Wait until that task finishes."));
        postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(other)), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted());
        postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "nodeIds", List.of(node)), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted());

        jdbc.update("update agent_actions set status = 'DONE' where id = ?", UUID.fromString(first));
        postAs(owner, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(node)), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted());
    }

    @Test
    void aWholeMapTaskBlocksTheSameTaskOnAnyNode() throws Exception {
        UUID node = createNode(owner, workspaceId, "Dropout");
        String whole = read(postAs(owner, Map.of("taskType", "CLUSTER"), W + "/tasks", workspaceId)).get("id").asText();
        jdbc.update("update agent_actions set status = 'QUEUED' where id = ?", UUID.fromString(whole));

        postAs(owner, Map.of("taskType", "CLUSTER", "nodeIds", List.of(node)), W + "/tasks", workspaceId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Already grouping the whole map. Wait until that task finishes."));
        postAs(owner, Map.of("taskType", "CLUSTER"), W + "/tasks", workspaceId)
                .andExpect(status().isConflict());
    }

    @Test
    void riskyTaskWaitsForApprovalThenRuns() throws Exception {
        String actionId = runAction();
        getAs(owner, W + "/actions/{a}", workspaceId, actionId)
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.needsApproval").value(true));
        getAs(owner, W + "/actions?status=WAITING_APPROVAL", workspaceId)
                .andExpect(jsonPath("$[0].id").value(actionId));

        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, actionId).andExpect(status().isOk());

        getAs(owner, W + "/actions/{a}", workspaceId, actionId)
                .andExpect(jsonPath("$.status").value("DONE"))
                .andExpect(jsonPath("$.reward").value(1.0))
                .andExpect(jsonPath("$.decidedBy").value(owner.id().toString()))
                .andExpect(jsonPath("$.result.status").value("SUCCEEDED"));
        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, actionId)
                .andExpect(status().isConflict());
        assertThat(taskScore("Runner", "RUN_EXPERIMENT")).isEqualTo(0.6);
    }

    @Test
    void failureRejectionAndRedirectEarnDifferentRewards() throws Exception {
        String failing = runAction();
        runnerFake.fail("ModuleNotFoundError: No module named 'torch'");
        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, failing).andExpect(status().isOk());
        getAs(owner, W + "/actions/{a}", workspaceId, failing)
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.reward").value(0.2));

        String rejected = runAction();
        postAs(owner, null, W + "/actions/{a}/reject", workspaceId, rejected)
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.reward").value(0.0));

        String redirected = runAction();
        postAs(owner, Map.of("instructions", "Less dropout", "payload", Map.of("params", Map.of("dropout", 0.2))),
                W + "/actions/{a}/redirect", workspaceId, redirected)
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.redirected").value(true))
                .andExpect(jsonPath("$.decidedBy").value(owner.id().toString()))
                .andExpect(jsonPath("$.payload.instructions").value("Less dropout"))
                .andExpect(jsonPath("$.payload.params.dropout").value(0.2));
        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, redirected).andExpect(status().isOk());
        getAs(owner, W + "/actions/{a}", workspaceId, redirected).andExpect(jsonPath("$.reward").value(0.6));
        assertThat(runnerFake.requests.get(runnerFake.requests.size() - 1).params()).containsEntry("dropout", 0.2);

        // 0.5 -> failure 0.2 -> 0.44 -> rejected 0.0 -> 0.352 -> redirected success 0.6 -> 0.4016
        assertThat(taskScore("Runner", "RUN_EXPERIMENT")).isCloseTo(0.4016, org.assertj.core.data.Offset.offset(1e-9));
        // planning each of the three experiments went fine: 0.5 -> 0.6 -> 0.68 -> 0.744
        assertThat(taskScore("Planner", "PLAN_EXPERIMENT")).isCloseTo(0.744, org.assertj.core.data.Offset.offset(1e-9));
    }

    @Test
    void pausedAgentKeepsWorkQueuedUntilResumed() throws Exception {
        String runner = agentId("Runner");
        String actionId = runAction();
        postAs(owner, null, W + "/agents/{a}/pause", workspaceId, runner)
                .andExpect(jsonPath("$.state").value("PAUSED"));

        postAs(owner, null, W + "/actions/{a}/approve", workspaceId, actionId).andExpect(status().isOk());
        getAs(owner, W + "/actions/{a}", workspaceId, actionId).andExpect(jsonPath("$.status").value("QUEUED"));
        postAs(owner, Map.of("taskType", "RUN_EXPERIMENT"), W + "/tasks", workspaceId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Every agent that can do RUN_EXPERIMENT is paused"));

        postAs(owner, null, W + "/agents/{a}/resume", workspaceId, runner).andExpect(jsonPath("$.state").value("IDLE"));
        getAs(owner, W + "/actions/{a}", workspaceId, actionId).andExpect(jsonPath("$.status").value("DONE"));
        postAs(owner, null, W + "/agents/{a}/resume", workspaceId, runner).andExpect(status().isConflict());
    }

    @Test
    void retireAndRestoreByHand() throws Exception {
        String critic = agentId("Critic");

        postAs(owner, null, W + "/agents/{a}/retire", workspaceId, critic).andExpect(jsonPath("$.state").value("RETIRED"));
        postAs(owner, Map.of("taskType", "COMPARE_RESULTS"), W + "/tasks", workspaceId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("No active agent can do COMPARE_RESULTS"));
        postAs(owner, null, W + "/agents/{a}/retire", workspaceId, critic).andExpect(status().isConflict());
        postAs(owner, null, W + "/agents/{a}/pause", workspaceId, critic).andExpect(status().isConflict());

        postAs(owner, null, W + "/agents/{a}/restore", workspaceId, critic).andExpect(jsonPath("$.state").value("IDLE"));
        postAs(owner, Map.of("taskType", "COMPARE_RESULTS", "payload",
                        Map.of("reported", Map.of("accuracy", 0.9), "obtained", Map.of("accuracy", 0.9))),
                W + "/tasks", workspaceId).andExpect(status().isAccepted());
    }

    @Test
    void userCanPickTheAgent() throws Exception {
        String keywordLinker = agentId("Linker (keywords)");

        postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "agentId", keywordLinker), W + "/tasks", workspaceId)
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.agentId").value(keywordLinker));
        postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "agentId", agentId("Reader")), W + "/tasks", workspaceId)
                .andExpect(status().isConflict());
        postAs(owner, Map.of("taskType", "SUGGEST_LINKS", "agentId", UUID.randomUUID()), W + "/tasks", workspaceId)
                .andExpect(status().isNotFound());
    }

    @Test
    void viewersWatchButCannotAct() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        String actionId = runAction();

        getAs(viewer, W + "/agents", workspaceId).andExpect(status().isOk());
        getAs(viewer, W + "/actions", workspaceId).andExpect(status().isOk());
        postAs(viewer, Map.of("taskType", "FIND_SOURCES"), W + "/tasks", workspaceId).andExpect(status().isForbidden());
        postAs(viewer, null, W + "/actions/{a}/approve", workspaceId, actionId).andExpect(status().isForbidden());
        postAs(viewer, null, W + "/agents/{a}/pause", workspaceId, agentId("Runner")).andExpect(status().isForbidden());
        getAs(register(), W + "/agents", workspaceId).andExpect(status().isForbidden());
    }

    /** A new experiment whose first run waits for approval; returns that RUN_EXPERIMENT action. */
    private String runAction() throws Exception {
        return runActionId(plannedExperiment(owner, workspaceId, Map.of()));
    }

    private String agentId(String name) throws Exception {
        for (JsonNode agent : read(getAs(owner, W + "/agents", workspaceId))) {
            if (agent.get("name").asText().equals(name)) {
                return agent.get("id").asText();
            }
        }
        throw new AssertionError("no agent " + name);
    }

    private double taskScore(String agentName, String taskType) {
        Double score = jdbc.queryForObject("""
                select round(s.score::numeric, 6) from agent_task_scores s join agents a on a.id = s.agent_id
                where a.workspace_id = ? and a.name = ? and s.task_type = ?
                """, Double.class, workspaceId, agentName, taskType);
        return score == null ? Double.NaN : score;
    }
}
