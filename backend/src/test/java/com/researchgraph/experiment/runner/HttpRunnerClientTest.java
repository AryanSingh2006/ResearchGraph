package com.researchgraph.experiment.runner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.researchgraph.experiment.runner.RunnerClient.LogLine;
import com.researchgraph.experiment.runner.RunnerClient.RunOutcome;
import com.researchgraph.experiment.runner.RunnerClient.RunRequest;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The client against a tiny local HTTP server that answers like the Python runner. */
class HttpRunnerClientTest {

    private HttpServer server;
    private HttpRunnerClient client;
    private final AtomicReference<String> runBody = new AtomicReference<>();
    private volatile String runAnswer = "";

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/packages", exchange -> answer(exchange, 200,
                "{\"python\":\"3.11.13\",\"packages\":{\"numpy\":\"2.2.6\"},\"missing\":[]}"));
        server.createContext("/check", exchange -> answer(exchange, 200,
                "{\"ok\":true,\"error\":null,\"imports\":[\"numpy\",\"sklearn\"]}"));
        server.createContext("/run", exchange -> {
            runBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            answer(exchange, 200, runAnswer);
        });
        server.start();
        client = new HttpRunnerClient(new RunnerProperties("http://127.0.0.1:" + server.getAddress().getPort() + "/",
                Duration.ofSeconds(5), 30, 512, 1000), new ObjectMapper());
    }

    @AfterEach
    void stop() {
        // one test stops it early on purpose
        server.stop(0);
    }

    @Test
    void packagesAndCheck() {
        assertThat(client.packages()).containsEntry("numpy", "2.2.6");
        assertThat(client.check("import numpy").imports()).containsExactly("numpy", "sklearn");
    }

    @Test
    void streamsLogLinesAndReadsTheResult() throws Exception {
        runAnswer = """
                {"type":"log","stream":"stdout","line":"epoch 1"}
                {"type":"log","stream":"stderr","line":"warning"}

                {"type":"result","exitCode":0,"timedOut":false,"metrics":{"test_accuracy":0.83},"durationMs":312,"environment":{"python":"3.11.13"},"error":null}
                """;
        List<LogLine> lines = new ArrayList<>();
        UUID runId = UUID.randomUUID();

        RunOutcome outcome = client.run(new RunRequest(runId, "print(1)", Map.of("seed", 1), List.of("numpy"), 30, 512),
                lines::add);

        assertThat(lines).extracting(LogLine::line).containsExactly("epoch 1", "warning");
        assertThat(outcome.succeeded()).isTrue();
        assertThat(outcome.metrics()).containsEntry("test_accuracy", 0.83);
        assertThat(outcome.log()).isEqualTo("epoch 1\n[err] warning\n");
        assertThat(outcome.stderrTail()).isEqualTo("warning");
        Map<?, ?> sent = new ObjectMapper().readValue(runBody.get(), Map.class);
        assertThat(sent.get("runId")).isEqualTo(runId.toString());
        assertThat(sent.get("timeoutSeconds")).isEqualTo(30);
    }

    @Test
    void longLogsAreCutAndBrokenStreamsAreReported() {
        StringBuilder many = new StringBuilder();
        for (int i = 0; i < 200; i++) {
            many.append("{\"type\":\"log\",\"stream\":\"stdout\",\"line\":\"line number ").append(i).append("\"}\n");
        }
        runAnswer = many + "{\"type\":\"result\",\"exitCode\":1,\"timedOut\":false,\"metrics\":null,\"durationMs\":5,"
                + "\"environment\":null,\"error\":null}\n";
        RunOutcome outcome = client.run(new RunRequest(UUID.randomUUID(), "x", Map.of(), List.of(), 30, 512), line -> { });
        assertThat(outcome.log()).hasSizeLessThan(1100).endsWith("[log cut here]\n");
        assertThat(outcome.succeeded()).isFalse();

        runAnswer = "{\"type\":\"log\",\"stream\":\"stdout\",\"line\":\"started\"}\n";
        assertThatThrownBy(() -> client.run(new RunRequest(UUID.randomUUID(), "x", Map.of(), List.of(), 30, 512),
                line -> { })).isInstanceOf(RunnerUnavailableException.class).hasMessageContaining("without a result");
    }

    @Test
    void aMissingRunnerIsReportedAsUnavailable() {
        server.stop(0);
        assertThatThrownBy(client::packages).isInstanceOf(RunnerUnavailableException.class);
    }

    private static void answer(com.sun.net.httpserver.HttpExchange exchange, int status, String body)
            throws java.io.IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
