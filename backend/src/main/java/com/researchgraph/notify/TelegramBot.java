package com.researchgraph.notify;

import com.researchgraph.agent.ActionStatus;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentActionRepository;
import com.researchgraph.agent.AgentDtos.ActionResponse;
import com.researchgraph.agent.AgentRepository;
import com.researchgraph.agent.ApprovalService;
import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.common.ApiException;
import com.researchgraph.notify.TelegramApi.Button;
import com.researchgraph.notify.TelegramApi.Update;
import com.researchgraph.workspace.Workspace;
import com.researchgraph.workspace.WorkspaceMember;
import com.researchgraph.workspace.WorkspaceMemberRepository;
import com.researchgraph.workspace.WorkspaceRepository;
import com.researchgraph.workspace.WorkspaceRole;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** Answers the messages and button presses that reach the bot. */
@Slf4j
@Service
@RequiredArgsConstructor
public class TelegramBot {

    static final String HELP = """
            ResearchGraph bot
            /status - what the agents are doing in your workspaces
            /approvals - actions waiting for your approval
            /approve <id> - approve an action (the first 8 characters of its id are enough)
            /reject <id> - reject an action
            /unlink - stop sending messages to this chat
            """;
    static final String NOT_LINKED = "This chat is not linked to a ResearchGraph account yet. In the web app open a "
            + "workspace, choose Telegram in its menu and press Link Telegram.";
    private static final int MAX_LISTED = 10;

    private final ObjectProvider<TelegramApi> api;
    private final TelegramLinkService links;
    private final ApprovalService approvalService;
    private final AgentActionRepository actionRepository;
    private final AgentRepository agentRepository;
    private final WorkspaceMemberRepository memberRepository;
    private final WorkspaceRepository workspaceRepository;
    private final UserRepository userRepository;

    public void handle(Update update) {
        try {
            if (update.callbackId() != null) {
                button(update);
            } else if (update.text() != null && update.text().startsWith("/")) {
                command(update.chatId(), update.text().trim());
            }
        } catch (RuntimeException e) {
            log.warn("Telegram update {} failed", update.updateId(), e);
            reply(update.chatId(), "Something went wrong on our side. Please try again.");
        }
    }

    private void command(long chatId, String text) {
        String[] parts = text.split("\\s+", 2);
        // in groups Telegram sends /status@BotName
        String name = parts[0].toLowerCase(Locale.ROOT).replaceFirst("@.*$", "");
        String argument = parts.length > 1 ? parts[1].trim() : "";
        if (name.equals("/start") && !argument.isEmpty()) {
            start(chatId, argument);
            return;
        }
        if (name.equals("/help") || name.equals("/start")) {
            reply(chatId, links.userOf(chatId).isPresent() ? HELP : NOT_LINKED + "\n\n" + HELP);
            return;
        }
        Optional<UUID> user = links.userOf(chatId);
        if (user.isEmpty()) {
            reply(chatId, NOT_LINKED);
            return;
        }
        UUID userId = user.get();
        switch (name) {
            case "/status" -> reply(chatId, status(userId));
            case "/approvals" -> approvals(chatId, userId);
            case "/approve" -> decide(chatId, userId, argument, true);
            case "/reject" -> decide(chatId, userId, argument, false);
            case "/unlink" -> {
                links.unlinkChat(chatId);
                reply(chatId, "Unlinked. This chat will not get messages any more.");
            }
            default -> reply(chatId, "I do not know that command.\n\n" + HELP);
        }
    }

    private void start(long chatId, String code) {
        Optional<UUID> user = links.link(code, chatId);
        if (user.isEmpty()) {
            reply(chatId, "That link has expired or was already used. Press Link Telegram in the web app again.");
            return;
        }
        String who = userRepository.findById(user.get()).map(User::getDisplayName).orElse("your account");
        reply(chatId, "Linked to " + who + ". You will get a message here when an agent waits for approval.\n\n" + HELP);
    }

    String status(UUID userId) {
        List<WorkspaceMember> memberships = memberRepository.findByUserId(userId);
        if (memberships.isEmpty()) {
            return "You are not in any workspace yet.";
        }
        Map<UUID, Workspace> workspaces = workspaces(memberships);
        StringBuilder out = new StringBuilder("Your workspaces\n");
        memberships.stream()
                .filter(m -> workspaces.containsKey(m.getWorkspaceId()))
                .sorted(Comparator.comparing(m -> workspaces.get(m.getWorkspaceId()).getName(),
                        String.CASE_INSENSITIVE_ORDER))
                .forEach(m -> {
                    UUID wid = m.getWorkspaceId();
                    long waiting = actionRepository.countByWorkspaceIdAndStatus(wid, ActionStatus.WAITING_APPROVAL);
                    long running = actionRepository.countByWorkspaceIdAndStatus(wid, ActionStatus.RUNNING);
                    long queued = actionRepository.countByWorkspaceIdAndStatus(wid, ActionStatus.QUEUED);
                    out.append("\n").append(workspaces.get(wid).getName()).append(" (").append(role(m.getRole()))
                            .append(")\n  ").append(waiting).append(" waiting for approval, ").append(running)
                            .append(" running, ").append(queued).append(" queued\n");
                });
        return out.toString().trim();
    }

    private void approvals(long chatId, UUID userId) {
        List<Waiting> waiting = waiting(userId);
        if (waiting.isEmpty()) {
            reply(chatId, "Nothing is waiting for approval.");
            return;
        }
        if (waiting.size() > MAX_LISTED) {
            reply(chatId, waiting.size() + " actions are waiting; here are the oldest " + MAX_LISTED + ".");
        }
        for (Waiting w : waiting.subList(0, Math.min(MAX_LISTED, waiting.size()))) {
            boolean canDecide = w.role() != WorkspaceRole.VIEWER;
            send(chatId, describe(w.workspace().getName(), w.action().getSummary(), agentName(w.action()),
                    w.action().getId()), canDecide ? buttons(w.action().getId()) : List.of());
        }
    }

    private void decide(long chatId, UUID userId, String prefix, boolean approve) {
        String wanted = prefix.toLowerCase(Locale.ROOT);
        if (wanted.length() < 4) {
            reply(chatId, "Add the action id, for example /" + (approve ? "approve" : "reject") + " 1a2b3c4d. "
                    + "/approvals lists them.");
            return;
        }
        List<Waiting> matches = waiting(userId).stream()
                .filter(w -> w.action().getId().toString().startsWith(wanted)).toList();
        if (matches.isEmpty()) {
            reply(chatId, "No action waiting for approval starts with " + prefix + ".");
            return;
        }
        if (matches.size() > 1) {
            reply(chatId, "More than one action starts with " + prefix + "; use more of the id.");
            return;
        }
        AgentAction action = matches.get(0).action();
        reply(chatId, decideAs(userId, action.getWorkspaceId(), action.getId(), approve));
    }

    private void button(Update update) {
        TelegramApi bot = api.getIfAvailable();
        String data = update.callbackData() == null ? "" : update.callbackData();
        Optional<UUID> user = links.userOf(update.chatId());
        if (bot == null) {
            return;
        }
        if (user.isEmpty()) {
            bot.answerCallback(update.callbackId(), "This chat is not linked any more.");
            return;
        }
        if (!data.matches("[ar]:[0-9a-f-]{36}")) {
            bot.answerCallback(update.callbackId(), "That button is out of date.");
            return;
        }
        UUID actionId = UUID.fromString(data.substring(2));
        Optional<AgentAction> action = actionRepository.findById(actionId);
        if (action.isEmpty()) {
            bot.answerCallback(update.callbackId(), "That action no longer exists.");
            return;
        }
        String result = decideAs(user.get(), action.get().getWorkspaceId(), actionId, data.startsWith("a:"));
        bot.answerCallback(update.callbackId(), result);
        if (update.messageId() != null) {
            String summary = action.get().getSummary() == null ? "Action " + shortId(actionId) : action.get().getSummary();
            bot.edit(update.chatId(), update.messageId(), summary + "\n\n" + result);
        }
    }

    /** Goes through ApprovalService as the linked user, so the usual role checks apply. */
    private String decideAs(UUID userId, UUID workspaceId, UUID actionId, boolean approve) {
        try {
            ActionResponse done = ActingUser.run(userId, () -> approve
                    ? approvalService.approve(workspaceId, actionId)
                    : approvalService.reject(workspaceId, actionId));
            return (approve ? "Approved: " : "Rejected: ") + (done.summary() == null ? shortId(actionId) : done.summary());
        } catch (AccessDeniedException e) {
            return "You can view this workspace but not approve or reject in it.";
        } catch (ApiException e) {
            return e.getMessage();
        }
    }

    // ---- notifications, used by ApprovalNotifier

    static String describe(String workspace, String summary, String agent, UUID actionId) {
        return "Waiting for approval in " + workspace + "\n"
                + (summary == null ? "An agent action" : summary) + "\n"
                + (agent == null ? "" : "Agent: " + agent + "\n")
                + "Id: " + shortId(actionId);
    }

    static List<Button> buttons(UUID actionId) {
        return List.of(new Button("Approve", "a:" + actionId), new Button("Reject", "r:" + actionId));
    }

    static String shortId(UUID id) {
        return id.toString().substring(0, 8);
    }

    // ---- helpers

    private record Waiting(AgentAction action, Workspace workspace, WorkspaceRole role) {
    }

    private List<Waiting> waiting(UUID userId) {
        List<WorkspaceMember> memberships = memberRepository.findByUserId(userId);
        Map<UUID, Workspace> workspaces = workspaces(memberships);
        List<Waiting> out = new ArrayList<>();
        for (WorkspaceMember m : memberships) {
            Workspace workspace = workspaces.get(m.getWorkspaceId());
            if (workspace == null) {
                continue;
            }
            actionRepository.findByWorkspaceIdAndStatusOrderByCreatedAtAsc(m.getWorkspaceId(), ActionStatus.WAITING_APPROVAL)
                    .forEach(a -> out.add(new Waiting(a, workspace, m.getRole())));
        }
        out.sort(Comparator.comparing(w -> w.action().getCreatedAt()));
        return out;
    }

    private Map<UUID, Workspace> workspaces(List<WorkspaceMember> memberships) {
        return workspaceRepository.findAllById(memberships.stream().map(WorkspaceMember::getWorkspaceId).toList())
                .stream().collect(Collectors.toMap(Workspace::getId, Function.identity()));
    }

    private String agentName(AgentAction action) {
        return agentRepository.findById(action.getAgentId()).map(a -> a.getName()).orElse(null);
    }

    private static String role(WorkspaceRole role) {
        return role.name().toLowerCase(Locale.ROOT);
    }

    private void reply(long chatId, String text) {
        send(chatId, text, List.of());
    }

    private void send(long chatId, String text, List<Button> buttons) {
        TelegramApi bot = api.getIfAvailable();
        if (bot != null) {
            bot.send(chatId, text, buttons);
        }
    }
}
