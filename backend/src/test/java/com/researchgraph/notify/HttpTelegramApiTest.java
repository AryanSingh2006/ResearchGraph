package com.researchgraph.notify;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.researchgraph.notify.TelegramApi.Button;
import com.researchgraph.notify.TelegramApi.Update;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The Bot API client against a local HTTP server that plays Telegram. */
class HttpTelegramApiTest {

    private final ObjectMapper json = new ObjectMapper();
    private final Map<String, JsonNode> received = new ConcurrentHashMap<>();
    private final Map<String, String> answers = new ConcurrentHashMap<>();
    private HttpServer server;
    private HttpTelegramApi api;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/botsecret-token/", exchange -> {
            String method = exchange.getRequestURI().getPath().substring("/botsecret-token/".length());
            received.put(method, json.readTree(exchange.getRequestBody()));
            byte[] body = answers.getOrDefault(method, "{\"ok\":true,\"result\":true}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(method.equals("broken") ? 500 : 200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
        api = new HttpTelegramApi(new TelegramProperties("secret-token",
                "http://127.0.0.1:" + server.getAddress().getPort(), Duration.ofSeconds(1), Duration.ofMinutes(10)));
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void readsTheBotNameOnceAndKeepsIt() {
        answers.put("getMe", "{\"ok\":true,\"result\":{\"username\":\"rg_bot\"}}");

        assertThat(api.username()).isEqualTo("rg_bot");
        answers.put("getMe", "{\"ok\":true,\"result\":{\"username\":\"changed\"}}");
        assertThat(api.username()).isEqualTo("rg_bot");
    }

    @Test
    void turnsUpdatesIntoMessagesAndButtonPresses() {
        answers.put("getUpdates", """
                {"ok":true,"result":[
                  {"update_id":7,"message":{"chat":{"id":42},"text":"/status"}},
                  {"update_id":8,"callback_query":{"id":"cb1","data":"a:123","message":{"message_id":99,"chat":{"id":42}}}},
                  {"update_id":9,"message":{"chat":{"id":42},"sticker":{}}}
                ]}""");

        List<Update> updates = api.updates(5, 25);

        assertThat(updates).containsExactly(
                Update.message(7, 42, "/status"),
                Update.button(8, 42, "cb1", "a:123", 99),
                Update.message(9, 42, ""));
        JsonNode request = received.get("getUpdates");
        assertThat(request.get("offset").asLong()).isEqualTo(5);
        assertThat(request.get("timeout").asInt()).isEqualTo(25);
        assertThat(request.get("allowed_updates").toString()).isEqualTo("[\"message\",\"callback_query\"]");
    }

    @Test
    void sendsMessagesWithButtonsInOneRow() {
        api.send(42, "Plain", List.of());
        assertThat(received.get("sendMessage").has("reply_markup")).isFalse();

        api.send(42, "Waiting for approval", List.of(new Button("Approve", "a:1"), new Button("Reject", "r:1")));
        JsonNode sent = received.get("sendMessage");
        assertThat(sent.get("chat_id").asLong()).isEqualTo(42);
        assertThat(sent.at("/link_preview_options/is_disabled").asBoolean()).isTrue();
        assertThat(sent.at("/reply_markup/inline_keyboard").size()).isEqualTo(1);
        assertThat(sent.at("/reply_markup/inline_keyboard/0/1/callback_data").asText()).isEqualTo("r:1");
    }

    @Test
    void answersButtonsAndEditsMessages() {
        api.answerCallback("cb1", "Approved");
        api.edit(42, 99, "Approved by you");

        assertThat(received.get("answerCallbackQuery").get("callback_query_id").asText()).isEqualTo("cb1");
        assertThat(received.get("editMessageText").get("message_id").asLong()).isEqualTo(99);
        assertThat(received.get("editMessageText").get("text").asText()).isEqualTo("Approved by you");
    }

    @Test
    void aServerErrorIsThrownForThePollerToRetry() {
        answers.put("getUpdates", "{\"ok\":false}");
        server.removeContext("/botsecret-token/");
        server.createContext("/botsecret-token/", exchange -> {
            exchange.sendResponseHeaders(502, -1);
            exchange.close();
        });

        assertThatThrownBy(() -> api.updates(0, 1)).isInstanceOf(RuntimeException.class);
    }
}
