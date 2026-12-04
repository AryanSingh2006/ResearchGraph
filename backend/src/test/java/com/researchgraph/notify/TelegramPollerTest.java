package com.researchgraph.notify;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.researchgraph.notify.TelegramApi.Update;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class TelegramPollerTest {

    private final TelegramApi api = mock(TelegramApi.class);
    private final TelegramBot bot = mock(TelegramBot.class);
    private final TelegramPoller poller = new TelegramPoller(api, bot,
            new TelegramProperties("token", null, Duration.ofSeconds(25), Duration.ofMinutes(10)));

    @AfterEach
    void stop() {
        poller.stop();
    }

    @Test
    void handsEveryUpdateToTheBotAndMovesTheOffsetPastIt() {
        when(api.updates(anyLong(), anyInt())).thenReturn(List.of());
        when(api.updates(0, 25)).thenReturn(List.of(Update.message(10, 1, "/help"), Update.message(11, 1, "/status")));

        poller.start();

        verify(bot, timeout(2000)).handle(Update.message(10, 1, "/help"));
        verify(bot, timeout(2000)).handle(Update.message(11, 1, "/status"));
        verify(api, timeout(2000).atLeastOnce()).updates(eq(12L), eq(25));
        assertThat(poller.isRunning()).isTrue();
    }

    @Test
    void aFailedPollIsRetriedAndStopEndsTheLoop() {
        when(api.updates(anyLong(), anyInt()))
                .thenThrow(new IllegalStateException("network down"))
                .thenReturn(List.of(Update.message(3, 1, "/help")))
                .thenReturn(List.of());

        poller.start();

        // first retry waits the starting backoff of 2 s
        verify(bot, timeout(5000)).handle(any());
        poller.stop();
        assertThat(poller.isRunning()).isFalse();
    }
}
