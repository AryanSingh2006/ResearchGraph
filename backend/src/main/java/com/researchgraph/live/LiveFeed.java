package com.researchgraph.live;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Pushes changes to everyone watching a workspace. Inside a transaction the message is sent only after
 * commit, so nobody sees a change that is later rolled back.
 */
@Component
@RequiredArgsConstructor
public class LiveFeed {

    public static final String ACTIONS = "actions";
    public static final String AGENTS = "agents";
    public static final String MAP = "map";
    public static final String RUNS = "runs";

    /** What arrives on /topic/workspaces/{workspaceId}/{channel}. */
    public record FeedMessage(String type, UUID workspaceId, Object data) {
    }

    private final SimpMessagingTemplate messaging;

    /** One output line of a running experiment, on /topic/workspaces/{workspaceId}/runs/{runId}/log. Sent at once. */
    public void runLog(UUID workspaceId, UUID runId, String stream, String line) {
        messaging.convertAndSend("/topic/workspaces/" + workspaceId + "/runs/" + runId + "/log",
                new FeedMessage("RUN_LOG", workspaceId, java.util.Map.of("runId", runId, "stream", stream, "line", line)));
    }

    public void publish(UUID workspaceId, String channel, String type, Object data) {
        String destination = "/topic/workspaces/" + workspaceId + "/" + channel;
        FeedMessage message = new FeedMessage(type, workspaceId, data);
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    messaging.convertAndSend(destination, message);
                }
            });
        } else {
            messaging.convertAndSend(destination, message);
        }
    }
}
