package com.researchgraph.live;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.support.FakeLlmConfig;
import com.researchgraph.support.SharedPostgres;
import org.springframework.context.annotation.Import;
import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * The live feed end to end: a real server port, the real virtual-thread executor (not inline) and a STOMP
 * client, the same way the browser will connect.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "researchgraph.jwt.secret=test-secret-that-is-at-least-32-characters-long",
        "researchgraph.agents.run-inline=false",
        "researchgraph.agents.explore-rate=0",
        "researchgraph.rate-limit.register-per-hour=100000"})
@Import(FakeLlmConfig.class)
class LiveFeedTest {

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = SharedPostgres.CONTAINER;

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private LiveFeed liveFeed;

    private final List<StompSession> sessions = new ArrayList<>();

    @AfterEach
    void disconnect() {
        for (StompSession session : sessions) {
            try {
                session.disconnect();
            } catch (RuntimeException alreadyClosedByServer) {
                // a refused subscribe closes the socket; isConnected() can still say true for a moment
            }
        }
    }

    @Test
    void agentWorkStreamsToSubscribersInOrder() throws Exception {
        String token = register();
        String workspaceId = post("/api/v1/workspaces", token, Map.of("name", "Live")).get("id").toString();
        String nodeId = post("/api/v1/workspaces/" + workspaceId + "/nodes", token, Map.of("type", "PAPER",
                "title", "Dropout", "content", "Dropout prevents overfitting. It drops units.")).get("id").toString();

        StompSession session = connect(token, new StompSessionHandlerAdapter() { }).get(5, TimeUnit.SECONDS);
        BlockingQueue<Map<String, Object>> actions = subscribe(session, "/topic/workspaces/" + workspaceId + "/actions");
        BlockingQueue<Map<String, Object>> map = subscribe(session, "/topic/workspaces/" + workspaceId + "/map");
        Thread.sleep(500); // let the SUBSCRIBE frames reach the broker before anything is published

        post("/api/v1/workspaces/" + workspaceId + "/tasks", token, Map.of("taskType", "SUMMARISE", "nodeIds", List.of(nodeId)));

        List<String> statuses = new ArrayList<>();
        while (!statuses.contains("DONE")) {
            Map<String, Object> message = actions.poll(10, TimeUnit.SECONDS);
            assertThat(message).as("action updates keep arriving").isNotNull();
            assertThat(message.get("type")).isEqualTo("ACTION_UPDATED");
            statuses.add(((Map<?, ?>) message.get("data")).get("status").toString());
        }
        assertThat(statuses).containsSubsequence("QUEUED", "RUNNING", "DONE");

        Map<String, Object> mapEvent = map.poll(10, TimeUnit.SECONDS);
        assertThat(mapEvent).isNotNull();
        Map<?, ?> data = (Map<?, ?>) mapEvent.get("data");
        assertThat(data.get("eventType")).isEqualTo("NODE_UPDATED");
        assertThat(data.get("actorAgentId")).isNotNull();
    }

    @Test
    void runLogLinesReachMembers() throws Exception {
        String token = register();
        UUID workspaceId = UUID.fromString(post("/api/v1/workspaces", token, Map.of("name", "Runs")).get("id").toString());
        UUID runId = UUID.randomUUID();

        StompSession session = connect(token, new StompSessionHandlerAdapter() { }).get(5, TimeUnit.SECONDS);
        BlockingQueue<Map<String, Object>> log =
                subscribe(session, "/topic/workspaces/" + workspaceId + "/runs/" + runId + "/log");
        Thread.sleep(500);

        liveFeed.runLog(workspaceId, runId, "stdout", "epoch 40/400");

        Map<String, Object> message = log.poll(10, TimeUnit.SECONDS);
        assertThat(message).isNotNull();
        assertThat(message.get("type")).isEqualTo("RUN_LOG");
        assertThat(((Map<?, ?>) message.get("data")).get("line")).isEqualTo("epoch 40/400");
    }

    @Test
    void connectWithoutTokenIsRefused() {
        CompletableFuture<StompSession> attempt = client().connectAsync(url(), new WebSocketHttpHeaders(),
                new StompHeaders(), new StompSessionHandlerAdapter() { });

        assertThatThrownBy(() -> attempt.get(5, TimeUnit.SECONDS)).isInstanceOf(ExecutionException.class);
    }

    @Test
    void subscribingToSomeoneElsesWorkspaceIsRefused() throws Exception {
        String owner = register();
        String workspaceId = post("/api/v1/workspaces", owner, Map.of("name", "Private")).get("id").toString();
        String stranger = register();

        CompletableFuture<String> refused = new CompletableFuture<>();
        StompSession session = connect(stranger, new StompSessionHandlerAdapter() {
            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                refused.complete(String.valueOf(headers.getFirst("message")));
            }

            @Override
            public void handleException(StompSession s, StompCommand command, StompHeaders headers, byte[] payload,
                                        Throwable exception) {
                refused.complete(String.valueOf(headers.getFirst("message")));
            }

            @Override
            public void handleTransportError(StompSession s, Throwable exception) {
                refused.complete("connection closed");
            }
        }).get(5, TimeUnit.SECONDS);
        session.subscribe("/topic/workspaces/" + workspaceId + "/actions", new MapHandler(new LinkedBlockingQueue<>()));

        assertThat(refused.get(5, TimeUnit.SECONDS)).isNotNull();
    }

    private CompletableFuture<StompSession> connect(String token, StompSessionHandlerAdapter handler) {
        StompHeaders headers = new StompHeaders();
        headers.add("Authorization", "Bearer " + token);
        CompletableFuture<StompSession> future = client().connectAsync(url(), new WebSocketHttpHeaders(), headers, handler);
        future.thenAccept(sessions::add);
        return future;
    }

    private static BlockingQueue<Map<String, Object>> subscribe(StompSession session, String destination) {
        BlockingQueue<Map<String, Object>> queue = new LinkedBlockingQueue<>();
        session.subscribe(destination, new MapHandler(queue));
        return queue;
    }

    private record MapHandler(BlockingQueue<Map<String, Object>> queue) implements StompFrameHandler {

        @Override
        public Type getPayloadType(StompHeaders headers) {
            return Map.class;
        }

        @Override
        @SuppressWarnings("unchecked")
        public void handleFrame(StompHeaders headers, Object payload) {
            queue.add((Map<String, Object>) payload);
        }
    }

    private WebSocketStompClient client() {
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        client.setMessageConverter(new MappingJackson2MessageConverter());
        return client;
    }

    private String url() {
        return "ws://localhost:" + port + "/ws";
    }

    private String register() {
        Map<?, ?> body = post("/api/v1/auth/register", null, Map.of(
                "email", "live-" + UUID.randomUUID() + "@example.com", "password", "live-password", "displayName", "Live " + UUID.randomUUID()));
        return body.get("accessToken").toString();
    }

    private Map<?, ?> post(String path, String token, Object body) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        Map<?, ?> response = rest.exchange(path, HttpMethod.POST, new HttpEntity<>(body, headers), Map.class).getBody();
        assertThat(response).isNotNull();
        return response;
    }
}
