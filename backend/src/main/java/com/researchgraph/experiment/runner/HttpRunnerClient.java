package com.researchgraph.experiment.runner;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;

/**
 * Talks to the runner over HTTP. A run is one POST whose answer is streamed as NDJSON: a "log" object per output
 * line while the script runs, then one "result" object. Lines are handed on as they arrive, so the live feed shows
 * the output during the run.
 */
@Component
public class HttpRunnerClient implements RunnerClient {

    private static final int STDERR_TAIL_LINES = 40;

    private final RunnerProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient http;

    public HttpRunnerClient(RunnerProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.http = HttpClient.newBuilder().connectTimeout(properties.requestTimeout()).build();
    }

    @Override
    public Map<String, String> packages() {
        JsonNode body = getJson("/packages");
        Map<String, String> packages = new LinkedHashMap<>();
        JsonNode list = body.has("packages") ? body.get("packages") : body;
        if (list.isObject()) {
            list.fields().forEachRemaining(entry -> packages.put(entry.getKey(), entry.getValue().asText()));
        } else {
            list.forEach(item -> packages.put(item.path("name").asText(), item.path("version").asText()));
        }
        return packages;
    }

    @Override
    public CheckResult check(String script) {
        JsonNode body = postJson("/check", Map.of("script", script));
        List<String> imports = new ArrayList<>();
        body.path("imports").forEach(item -> imports.add(item.asText()));
        return new CheckResult(body.path("ok").asBoolean(), textOrNull(body.get("error")), imports);
    }

    @Override
    public RunOutcome run(RunRequest request, Consumer<LogLine> onLog) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("runId", request.runId());
        body.put("script", request.script());
        body.put("params", request.params());
        body.put("packages", request.packages());
        body.put("timeoutSeconds", request.timeoutSeconds());
        body.put("memoryMb", request.memoryMb());
        // the runner enforces the run limit itself; this only guards against a runner that hangs
        Duration wait = Duration.ofSeconds(request.timeoutSeconds() + 60L);
        HttpResponse<Stream<String>> response;
        try {
            response = http.send(post("/run", body).timeout(wait).build(), HttpResponse.BodyHandlers.ofLines());
        } catch (IOException e) {
            throw new RunnerUnavailableException("The runner is not reachable at " + properties.url(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RunnerUnavailableException("Interrupted while waiting for the runner", e);
        }
        if (response.statusCode() != 200) {
            response.body().close();
            throw new RunnerUnavailableException("The runner answered " + response.statusCode());
        }
        return read(response.body(), onLog);
    }

    RunOutcome read(Stream<String> lines, Consumer<LogLine> onLog) {
        StringBuilder log = new StringBuilder();
        Deque<String> stderr = new ArrayDeque<>();
        JsonNode result = null;
        try (lines) {
            for (String raw : (Iterable<String>) lines::iterator) {
                if (raw.isBlank()) {
                    continue;
                }
                JsonNode message = objectMapper.readTree(raw);
                String type = message.path("type").asText();
                if ("log".equals(type)) {
                    LogLine line = new LogLine(message.path("stream").asText("stdout"), message.path("line").asText());
                    appendCapped(log, line);
                    if ("stderr".equals(line.stream())) {
                        stderr.addLast(line.line());
                        if (stderr.size() > STDERR_TAIL_LINES) {
                            stderr.removeFirst();
                        }
                    }
                    onLog.accept(line);
                } else if ("result".equals(type)) {
                    result = message;
                }
            }
        } catch (JsonProcessingException e) {
            throw new RunnerUnavailableException("The runner sent a line that is not JSON", e);
        } catch (UncheckedIOException e) {
            throw new RunnerUnavailableException("The connection to the runner broke during the run", e);
        }
        if (result == null) {
            throw new RunnerUnavailableException("The runner ended the run without a result");
        }
        return new RunOutcome(
                result.path("exitCode").asInt(-1),
                result.path("timedOut").asBoolean(false),
                toMap(result.get("metrics")),
                result.path("durationMs").asLong(0),
                toMap(result.get("environment")),
                textOrNull(result.get("error")),
                log.toString(),
                String.join("\n", stderr));
    }

    private void appendCapped(StringBuilder log, LogLine line) {
        int max = properties.maxLogChars();
        if (log.length() >= max) {
            return;
        }
        String text = ("stderr".equals(line.stream()) ? "[err] " : "") + line.line() + "\n";
        if (log.length() + text.length() > max) {
            log.append(text, 0, max - log.length()).append("\n[log cut here]\n");
        } else {
            log.append(text);
        }
    }

    private JsonNode getJson(String path) {
        return send(HttpRequest.newBuilder(uri(path)).timeout(properties.requestTimeout()).GET().build());
    }

    private JsonNode postJson(String path, Object body) {
        return send(post(path, body).timeout(properties.requestTimeout()).build());
    }

    private JsonNode send(HttpRequest request) {
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                throw new RunnerUnavailableException("The runner answered " + response.statusCode());
            }
            return objectMapper.readTree(response.body());
        } catch (IOException e) {
            throw new RunnerUnavailableException("The runner is not reachable at " + properties.url(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RunnerUnavailableException("Interrupted while waiting for the runner", e);
        }
    }

    private HttpRequest.Builder post(String path, Object body) {
        try {
            return HttpRequest.newBuilder(uri(path))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Cannot write the runner request", e);
        }
    }

    private URI uri(String path) {
        String base = properties.url().endsWith("/") ? properties.url().substring(0, properties.url().length() - 1)
                : properties.url();
        return URI.create(base + path);
    }

    private Map<String, Object> toMap(JsonNode node) {
        if (node == null || !node.isObject()) {
            return null;
        }
        return objectMapper.convertValue(node, new TypeReference<>() {
        });
    }

    private static String textOrNull(JsonNode node) {
        return node == null || node.isNull() ? null : node.asText();
    }
}
