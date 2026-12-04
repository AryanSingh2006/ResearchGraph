package com.researchgraph.notify;

import com.researchgraph.agent.ActionChangedEvent;
import com.researchgraph.agent.ActionStatus;
import com.researchgraph.workspace.Workspace;
import com.researchgraph.workspace.WorkspaceMember;
import com.researchgraph.workspace.WorkspaceMemberRepository;
import com.researchgraph.workspace.WorkspaceRepository;
import com.researchgraph.workspace.WorkspaceRole;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/** Sends "waiting for approval" with Approve / Reject buttons to the linked owners and editors of the workspace. */
@Slf4j
@Component
@RequiredArgsConstructor
public class ApprovalNotifier {

    private final ObjectProvider<TelegramApi> api;
    private final TelegramLinkRepository linkRepository;
    private final WorkspaceMemberRepository memberRepository;
    private final WorkspaceRepository workspaceRepository;

    // an action can be published more than once while it waits; each one is announced once
    private final Set<UUID> announced = Collections.newSetFromMap(new LinkedHashMap<>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<UUID, Boolean> eldest) {
            return size() > 2000;
        }
    });

    // after commit, so a quick tap on Approve finds the action saved
    @TransactionalEventListener(fallbackExecution = true)
    public void onActionChanged(ActionChangedEvent event) {
        TelegramApi bot = api.getIfAvailable();
        if (bot == null || event.status() != ActionStatus.WAITING_APPROVAL) {
            return;
        }
        synchronized (announced) {
            if (!announced.add(event.actionId())) {
                return;
            }
        }
        // the Telegram call must not hold up the agent that published the action
        Thread.ofVirtual().name("telegram-notify").start(() -> notify(bot, event));
    }

    void notify(TelegramApi bot, ActionChangedEvent event) {
        try {
            List<UUID> deciders = memberRepository.findByWorkspaceId(event.workspaceId()).stream()
                    .filter(m -> m.getRole() != WorkspaceRole.VIEWER)
                    .map(WorkspaceMember::getUserId)
                    .toList();
            List<TelegramLink> chats = linkRepository.findAllById(deciders);
            if (chats.isEmpty()) {
                return;
            }
            String workspace = workspaceRepository.findById(event.workspaceId()).map(Workspace::getName).orElse("a workspace");
            String text = TelegramBot.describe(workspace, event.summary(), event.agentName(), event.actionId());
            for (TelegramLink chat : chats) {
                try {
                    bot.send(chat.getChatId(), text, TelegramBot.buttons(event.actionId()));
                } catch (RuntimeException e) {
                    log.warn("Telegram message to a linked chat failed: {}", e.getClass().getSimpleName());
                }
            }
        } catch (RuntimeException e) {
            log.warn("Approval notification for action {} failed", event.actionId(), e);
        }
    }
}
