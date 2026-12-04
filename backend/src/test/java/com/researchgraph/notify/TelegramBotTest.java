package com.researchgraph.notify;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.notify.TelegramApi.Update;
import com.researchgraph.support.ApiTestBase;
import com.researchgraph.support.FakeTelegramApi;
import com.researchgraph.support.FakeTelegramApi.Sent;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

class TelegramBotTest extends ApiTestBase {

    private static final String TELEGRAM = "/api/v1/notify/telegram";
    private static final AtomicLong CHATS = new AtomicLong(System.nanoTime() % 1_000_000_000L);

    @Autowired
    private FakeTelegramApi telegram;

    @Autowired
    private TelegramBot bot;

    @Autowired
    private ApplicationContext context;

    private long updates;

    @BeforeEach
    void resetTelegram() {
        telegram.reset();
    }

    @Test
    void linksAChatWithAOneTimeCode() throws Exception {
        TestUser user = register();
        getAs(user, TELEGRAM).andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.botUsername").value("researchgraph_test_bot"))
                .andExpect(jsonPath("$.linked").value(false));

        JsonNode code = read(postAs(user, null, TELEGRAM + "/link").andExpect(status().isOk()));
        assertThat(code.get("url").asText())
                .isEqualTo("https://t.me/researchgraph_test_bot?start=" + code.get("code").asText());
        long chat = CHATS.incrementAndGet();
        say(chat, "/start " + code.get("code").asText());

        assertThat(last(chat)).startsWith("Linked to Test User");
        getAs(user, TELEGRAM).andExpect(jsonPath("$.linked").value(true));

        // a code works once
        say(CHATS.incrementAndGet(), "/start " + code.get("code").asText());
        assertThat(telegram.sent.get(telegram.sent.size() - 1).text()).contains("expired or was already used");

        deleteAs(user, TELEGRAM).andExpect(status().isNoContent());
        say(chat, "/status");
        assertThat(last(chat)).isEqualTo(TelegramBot.NOT_LINKED);
    }

    @Test
    void unknownChatsAreAskedToLink() {
        long chat = CHATS.incrementAndGet();
        say(chat, "/approvals");
        assertThat(last(chat)).isEqualTo(TelegramBot.NOT_LINKED);
        say(chat, "/help@researchgraph_test_bot");
        assertThat(last(chat)).contains("/approve <id>");
    }

    @Test
    void statusListsWorkspacesWithWaitingActions() throws Exception {
        TestUser owner = register();
        UUID workspaceId = createWorkspace(owner);
        plannedExperiment(owner, workspaceId, Map.of());
        long chat = link(owner);

        say(chat, "/status");
        assertThat(last(chat)).contains("Dropout study (owner)", "1 waiting for approval");
    }

    @Test
    void editorsAreNotifiedAndApproveWithTheButton() throws Exception {
        TestUser owner = register();
        TestUser editor = register();
        TestUser viewer = register();
        UUID workspaceId = createWorkspace(owner);
        addMember(owner, workspaceId, editor, "EDITOR");
        addMember(owner, workspaceId, viewer, "VIEWER");
        long editorChat = link(editor);
        long viewerChat = link(viewer);

        String actionId = runActionId(plannedExperiment(owner, workspaceId, Map.of()));

        Sent notice = waitFor(() -> telegram.to(editorChat).stream()
                .filter(s -> s.text().startsWith("Waiting for approval")).findFirst().orElse(null));
        assertThat(notice.text()).contains("Dropout study", "Id: " + actionId.substring(0, 8));
        assertThat(notice.buttons()).extracting(TelegramApi.Button::data)
                .containsExactly("a:" + actionId, "r:" + actionId);
        assertThat(telegram.to(viewerChat)).noneMatch(s -> s.text().startsWith("Waiting for approval"));

        bot.handle(Update.button(++updates, editorChat, "cb1", "a:" + actionId, 42));

        assertThat(telegram.answers).singleElement().asString().startsWith("Approved: ");
        assertThat(telegram.edited).singleElement().satisfies(e -> assertThat(e.text()).contains("Approved: "));
        assertThat(read(getAs(owner, "/api/v1/workspaces/{id}/actions/{a}", workspaceId, actionId))
                .get("decidedBy").asText()).isEqualTo(editor.id().toString());
    }

    @Test
    void viewersCannotDecideAndCommandsTakeAShortId() throws Exception {
        TestUser owner = register();
        TestUser viewer = register();
        UUID workspaceId = createWorkspace(owner);
        addMember(owner, workspaceId, viewer, "VIEWER");
        String actionId = runActionId(plannedExperiment(owner, workspaceId, Map.of()));
        String shortId = actionId.substring(0, 8);

        long viewerChat = link(viewer);
        say(viewerChat, "/approvals");
        assertThat(telegram.to(viewerChat).get(telegram.to(viewerChat).size() - 1).buttons()).isEmpty();
        say(viewerChat, "/approve " + shortId);
        assertThat(last(viewerChat)).isEqualTo("You can view this workspace but not approve or reject in it.");

        long ownerChat = link(owner);
        say(ownerChat, "/reject");
        assertThat(last(ownerChat)).startsWith("Add the action id");
        say(ownerChat, "/reject " + shortId);
        assertThat(last(ownerChat)).startsWith("Rejected: ");
        getAs(owner, "/api/v1/workspaces/{id}/actions/{a}", workspaceId, actionId)
                .andExpect(jsonPath("$.status").value("REJECTED"));
        say(ownerChat, "/reject " + shortId);
        assertThat(last(ownerChat)).isEqualTo("No action waiting for approval starts with " + shortId + ".");
    }

    @Test
    void noRealBotWithoutAToken() {
        assertThat(context.getBeanNamesForType(TelegramPoller.class)).isEmpty();
        assertThat(context.getBeansOfType(TelegramApi.class)).containsOnlyKeys("fakeTelegramApi");
    }

    @Test
    void linkCodesNeedLogin() throws Exception {
        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(TELEGRAM + "/link"), null, null)
                .andExpect(status().isUnauthorized());
    }

    private long link(TestUser user) throws Exception {
        String code = read(postAs(user, null, TELEGRAM + "/link")).get("code").asText();
        long chat = CHATS.incrementAndGet();
        say(chat, "/start " + code);
        return chat;
    }

    private void say(long chat, String text) {
        bot.handle(Update.message(++updates, chat, text));
    }

    private String last(long chat) {
        List<Sent> sent = telegram.to(chat);
        assertThat(sent).isNotEmpty();
        return sent.get(sent.size() - 1).text();
    }

    private static <T> T waitFor(Supplier<T> check) throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            T value = check.get();
            if (value != null) {
                return value;
            }
            Thread.sleep(50);
        }
        throw new AssertionError("Timed out");
    }
}
