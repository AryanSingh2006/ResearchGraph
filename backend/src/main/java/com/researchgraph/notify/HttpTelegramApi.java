package com.researchgraph.notify;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Telegram Bot API over HTTPS with Spring's RestClient. */
public class HttpTelegramApi implements TelegramApi {

    private final RestClient client;
    private volatile String username;

    public HttpTelegramApi(TelegramProperties properties) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        // a long poll holds the request open, so the read timeout must be longer than the poll
        factory.setReadTimeout(properties.pollTimeout().plusSeconds(15));
        this.client = RestClient.builder()
                .baseUrl(properties.apiUrl() + "/bot" + properties.botToken())
                .requestFactory(factory)
                .build();
    }

    @Override
    public String username() {
        if (username == null) {
            username = call("getMe", Map.of()).path("result").path("username").asText(null);
        }
        return username;
    }

    @Override
    public List<Update> updates(long offset, int timeoutSeconds) {
        JsonNode result = call("getUpdates", Map.of("offset", offset, "timeout", timeoutSeconds,
                "allowed_updates", List.of("message", "callback_query"))).path("result");
        List<Update> updates = new ArrayList<>();
        for (JsonNode u : result) {
            long id = u.path("update_id").asLong();
            if (u.has("callback_query")) {
                JsonNode q = u.get("callback_query");
                updates.add(Update.button(id, q.path("message").path("chat").path("id").asLong(), q.path("id").asText(),
                        q.path("data").asText(""), q.path("message").path("message_id").asLong()));
            } else if (u.path("message").has("text")) {
                JsonNode m = u.get("message");
                updates.add(Update.message(id, m.path("chat").path("id").asLong(), m.path("text").asText()));
            } else {
                // stickers, photos and so on: skipped, but the offset still has to move past them
                updates.add(Update.message(id, u.path("message").path("chat").path("id").asLong(), ""));
            }
        }
        return updates;
    }

    @Override
    public void send(long chatId, String text, List<Button> buttons) {
        Map<String, Object> body = new HashMap<>(Map.of("chat_id", chatId, "text", text,
                "link_preview_options", Map.of("is_disabled", true)));
        if (!buttons.isEmpty()) {
            body.put("reply_markup", Map.of("inline_keyboard", List.of(buttons.stream()
                    .map(b -> Map.of("text", b.text(), "callback_data", b.data())).toList())));
        }
        call("sendMessage", body);
    }

    @Override
    public void answerCallback(String callbackId, String text) {
        call("answerCallbackQuery", Map.of("callback_query_id", callbackId, "text", text));
    }

    @Override
    public void edit(long chatId, long messageId, String text) {
        call("editMessageText", Map.of("chat_id", chatId, "message_id", messageId, "text", text));
    }

    private JsonNode call(String method, Map<String, Object> body) {
        return client.post().uri("/" + method).contentType(MediaType.APPLICATION_JSON).body(body)
                .retrieve().body(JsonNode.class);
    }
}
