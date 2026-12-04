package com.researchgraph.notify;

import com.researchgraph.notify.TelegramApi.Update;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/** Long polling on one virtual thread: no public URL or webhook needed, so it works on a laptop. */
@Slf4j
@Component
@ConditionalOnExpression(TelegramConfig.TOKEN_SET)
@RequiredArgsConstructor
public class TelegramPoller implements SmartLifecycle {

    private static final Duration MAX_BACKOFF = Duration.ofMinutes(1);

    private final TelegramApi api;
    private final TelegramBot bot;
    private final TelegramProperties properties;
    private volatile boolean running;
    private Thread thread;

    @Override
    public void start() {
        running = true;
        thread = Thread.ofVirtual().name("telegram-poll").start(this::loop);
        log.info("Telegram bot started");
    }

    @Override
    public void stop() {
        running = false;
        if (thread != null) {
            thread.interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    private void loop() {
        long offset = 0;
        Duration backoff = Duration.ofSeconds(2);
        while (running) {
            try {
                List<Update> updates = api.updates(offset, (int) properties.pollTimeout().toSeconds());
                for (Update update : updates) {
                    offset = Math.max(offset, update.updateId() + 1);
                    bot.handle(update);
                }
                backoff = Duration.ofSeconds(2);
            } catch (RuntimeException e) {
                if (!running) {
                    return;
                }
                // only the type: the message of a failed call can contain the URL, and the URL contains the token
                log.warn("Telegram poll failed ({}), retrying in {}s", e.getClass().getSimpleName(), backoff.toSeconds());
                try {
                    Thread.sleep(backoff);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
                backoff = backoff.multipliedBy(2).compareTo(MAX_BACKOFF) > 0 ? MAX_BACKOFF : backoff.multipliedBy(2);
            }
        }
    }
}
