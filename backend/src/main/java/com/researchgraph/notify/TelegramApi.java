package com.researchgraph.notify;

import java.util.List;

/** The few Bot API calls the bot needs. Kept as an interface so tests run without the network. */
public interface TelegramApi {

    /** The bot's @username, used for t.me deep links. */
    String username();

    /** Long poll: waits up to timeoutSeconds for updates after offset. */
    List<Update> updates(long offset, int timeoutSeconds);

    void send(long chatId, String text, List<Button> buttons);

    void answerCallback(String callbackId, String text);

    void edit(long chatId, long messageId, String text);

    /** A text message or a button press; the fields of the other kind are null. */
    record Update(long updateId, long chatId, String text, String callbackId, String callbackData, Long messageId) {

        public static Update message(long updateId, long chatId, String text) {
            return new Update(updateId, chatId, text, null, null, null);
        }

        public static Update button(long updateId, long chatId, String callbackId, String data, long messageId) {
            return new Update(updateId, chatId, null, callbackId, data, messageId);
        }
    }

    record Button(String text, String data) {
    }
}
