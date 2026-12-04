package com.researchgraph.support;

import com.researchgraph.notify.TelegramApi;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Records what the bot would send to Telegram. */
public class FakeTelegramApi implements TelegramApi {

    public record Sent(long chatId, String text, List<Button> buttons) {
    }

    public record Edited(long chatId, long messageId, String text) {
    }

    public final List<Sent> sent = new CopyOnWriteArrayList<>();
    public final List<String> answers = new CopyOnWriteArrayList<>();
    public final List<Edited> edited = new CopyOnWriteArrayList<>();

    public void reset() {
        sent.clear();
        answers.clear();
        edited.clear();
    }

    public List<Sent> to(long chatId) {
        return sent.stream().filter(s -> s.chatId() == chatId).toList();
    }

    @Override
    public String username() {
        return "researchgraph_test_bot";
    }

    @Override
    public List<Update> updates(long offset, int timeoutSeconds) {
        return List.of();
    }

    @Override
    public void send(long chatId, String text, List<Button> buttons) {
        sent.add(new Sent(chatId, text, buttons));
    }

    @Override
    public void answerCallback(String callbackId, String text) {
        answers.add(text);
    }

    @Override
    public void edit(long chatId, long messageId, String text) {
        edited.add(new Edited(chatId, messageId, text));
    }
}
