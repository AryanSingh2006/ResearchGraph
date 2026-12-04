package com.researchgraph.common;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.springframework.http.HttpMethod;

/**
 * Every workspace endpoint against the two roles that must be refused: a viewer may read but never write, a user
 * who is not a member may do neither. One workspace with one of everything is built first; the refused calls
 * must not change it, so they can all share it.
 */
class PermissionMatrixTest extends ApiTestBase {

    private static final String W = "/api/v1/workspaces/";

    private record Call(HttpMethod method, String path, Object body) {

        @Override
        public String toString() {
            return method + " " + path.replaceAll("[0-9a-f]{8}-[0-9a-f-]{27}", "{id}");
        }
    }

    @TestFactory
    Stream<DynamicTest> viewersReadButNeverWriteAndStrangersDoNeither() throws Exception {
        TestUser owner = register();
        TestUser viewer = register();
        TestUser stranger = register();
        UUID wid = createWorkspace(owner);
        addMember(owner, wid, viewer, "VIEWER");
        String ws = W + wid;

        UUID a = createNode(owner, wid, "Dropout");
        UUID b = createNode(owner, wid, "Batch norm");
        UUID topic = createId(owner, Map.of("name", "Regularisation"), ws + "/topics");
        UUID tag = createId(owner, Map.of("name", "baseline"), ws + "/tags");
        UUID note = createId(owner, Map.of("kind", "NOTE", "body", "Check table 2"), ws + "/nodes/" + a + "/notes");
        UUID edge = createId(owner, Map.of("sourceId", a, "targetId", b, "type", "RELATED"), ws + "/edges");
        JsonNode experiment = plannedExperiment(owner, wid, Map.of());
        String experimentId = experiment.get("id").asText();
        String runId = experiment.get("runs").get(0).get("id").asText();
        String actionId = runActionId(experiment);
        String agentId = read(getAs(owner, ws + "/agents")).get(0).get("id").asText();

        List<Call> reads = List.of(
                new Call(HttpMethod.GET, ws, null),
                new Call(HttpMethod.GET, ws + "/map", null),
                new Call(HttpMethod.GET, ws + "/nodes", null),
                new Call(HttpMethod.GET, ws + "/nodes/" + a, null),
                new Call(HttpMethod.GET, ws + "/nodes/" + a + "/notes", null),
                new Call(HttpMethod.GET, ws + "/topics", null),
                new Call(HttpMethod.GET, ws + "/tags", null),
                new Call(HttpMethod.GET, ws + "/edges", null),
                new Call(HttpMethod.GET, ws + "/members", null),
                new Call(HttpMethod.GET, ws + "/agents", null),
                new Call(HttpMethod.GET, ws + "/actions", null),
                new Call(HttpMethod.GET, ws + "/actions/" + actionId, null),
                new Call(HttpMethod.GET, ws + "/experiments", null),
                new Call(HttpMethod.GET, ws + "/experiments/" + experimentId, null),
                new Call(HttpMethod.GET, ws + "/experiments/" + experimentId + "/suggestions", null),
                new Call(HttpMethod.GET, ws + "/runs/" + runId, null),
                new Call(HttpMethod.GET, ws + "/memory", null),
                new Call(HttpMethod.GET, ws + "/timeline", null),
                new Call(HttpMethod.GET, ws + "/search?q=dropout", null),
                new Call(HttpMethod.GET, ws + "/export?format=json", null));

        List<Call> writes = List.of(
                new Call(HttpMethod.PATCH, ws, Map.of("name", "Taken over")),
                new Call(HttpMethod.DELETE, ws, null),
                new Call(HttpMethod.POST, ws + "/members", Map.of("email", stranger.email(), "role", "EDITOR")),
                new Call(HttpMethod.POST, ws + "/share-links", Map.of()),
                new Call(HttpMethod.POST, ws + "/nodes", Map.of("type", "PAPER", "title", "Sneaky")),
                new Call(HttpMethod.PATCH, ws + "/nodes/" + a, Map.of("title", "Renamed")),
                new Call(HttpMethod.DELETE, ws + "/nodes/" + b, null),
                new Call(HttpMethod.PUT, ws + "/nodes/" + a + "/tags", Map.of("tagIds", List.of(tag))),
                new Call(HttpMethod.POST, ws + "/import",
                        Map.of("items", List.of(Map.of("url", "https://example.com/x", "title", "X")))),
                new Call(HttpMethod.POST, ws + "/nodes/" + a + "/notes", Map.of("kind", "NOTE", "body", "Mine now")),
                new Call(HttpMethod.PATCH, ws + "/notes/" + note, Map.of("body", "Changed")),
                new Call(HttpMethod.DELETE, ws + "/notes/" + note, null),
                new Call(HttpMethod.POST, ws + "/topics", Map.of("name", "Other")),
                new Call(HttpMethod.PATCH, ws + "/topics/" + topic, Map.of("name", "Renamed")),
                new Call(HttpMethod.DELETE, ws + "/topics/" + topic, null),
                new Call(HttpMethod.POST, ws + "/tags", Map.of("name", "other")),
                new Call(HttpMethod.DELETE, ws + "/tags/" + tag, null),
                new Call(HttpMethod.POST, ws + "/edges", Map.of("sourceId", b, "targetId", a, "type", "SUPPORTS")),
                new Call(HttpMethod.PATCH, ws + "/edges/" + edge, Map.of("label", "changed")),
                new Call(HttpMethod.POST, ws + "/edges/" + edge + "/accept", null),
                new Call(HttpMethod.POST, ws + "/edges/" + edge + "/reject", null),
                new Call(HttpMethod.DELETE, ws + "/edges/" + edge, null),
                new Call(HttpMethod.POST, ws + "/tasks", Map.of("taskType", "CLUSTER")),
                new Call(HttpMethod.POST, ws + "/actions/" + actionId + "/approve", null),
                new Call(HttpMethod.POST, ws + "/actions/" + actionId + "/reject", null),
                new Call(HttpMethod.POST, ws + "/actions/" + actionId + "/redirect", Map.of("instructions", "Stop")),
                new Call(HttpMethod.POST, ws + "/agents/" + agentId + "/pause", null),
                new Call(HttpMethod.POST, ws + "/agents/" + agentId + "/resume", null),
                new Call(HttpMethod.POST, ws + "/agents/" + agentId + "/retire", null),
                new Call(HttpMethod.POST, ws + "/agents/" + agentId + "/restore", null),
                new Call(HttpMethod.POST, ws + "/experiments", Map.of("title", "Mine",
                        "template", "dropout_two_moons", "reportedMetrics", Map.of("test_accuracy", 0.83))),
                new Call(HttpMethod.POST, ws + "/experiments/" + experimentId + "/runs", Map.of()),
                new Call(HttpMethod.POST, ws + "/experiments/" + experimentId + "/what-if",
                        Map.of("params", Map.of("dropout", 0.2))),
                new Call(HttpMethod.POST, ws + "/samples/dropout-two-moons", null));

        List<DynamicTest> tests = new ArrayList<>();
        for (Call call : reads) {
            tests.add(DynamicTest.dynamicTest("viewer may " + call, () -> expect(viewer, call, 200)));
            tests.add(DynamicTest.dynamicTest("stranger may not " + call, () -> expect(stranger, call, 403)));
        }
        for (Call call : writes) {
            tests.add(DynamicTest.dynamicTest("viewer may not " + call, () -> expect(viewer, call, 403)));
            tests.add(DynamicTest.dynamicTest("stranger may not " + call, () -> expect(stranger, call, 403)));
        }
        tests.add(DynamicTest.dynamicTest("nothing changed", () -> {
            getAs(owner, ws + "/nodes/" + b).andExpect(status().isOk());
            getAs(owner, ws + "/edges").andExpect(status().isOk())
                    .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers
                            .jsonPath("$[0].status").value("ACCEPTED"));
            getAs(owner, ws + "/actions/" + actionId).andExpect(
                    org.springframework.test.web.servlet.result.MockMvcResultMatchers
                            .jsonPath("$.status").value("WAITING_APPROVAL"));
        }));
        return tests.stream();
    }

    private void expect(TestUser user, Call call, int code) throws Exception {
        send(request(call.method(), call.path()), user, call.body()).andExpect(status().is(code));
    }
}
