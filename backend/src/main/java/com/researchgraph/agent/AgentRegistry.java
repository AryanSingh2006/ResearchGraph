package com.researchgraph.agent;

import com.researchgraph.agent.AgentDtos.AgentResponse;
import com.researchgraph.live.LiveFeed;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Knows the team of every workspace and which worker bean does the job for an agent.
 * The team is seeded once per workspace: one agent per role and two Linkers with different strategies.
 */
@Slf4j
@Service
public class AgentRegistry {

    private record Member(String name, AgentRole role, String strategy) {
    }

    static final List<Member> TEAM = List.of(
            new Member("Reader", AgentRole.READER, Agent.DEFAULT_STRATEGY),
            new Member("Scout", AgentRole.SCOUT, Agent.DEFAULT_STRATEGY),
            new Member("Librarian", AgentRole.LIBRARIAN, Agent.DEFAULT_STRATEGY),
            new Member("Linker (embeddings)", AgentRole.LINKER, "embedding"),
            new Member("Linker (keywords)", AgentRole.LINKER, "keyword"),
            new Member("Planner", AgentRole.PLANNER, Agent.DEFAULT_STRATEGY),
            new Member("EnvSetup", AgentRole.ENV_SETUP, Agent.DEFAULT_STRATEGY),
            new Member("Runner", AgentRole.RUNNER, Agent.DEFAULT_STRATEGY),
            new Member("Debugger", AgentRole.DEBUGGER, Agent.DEFAULT_STRATEGY),
            new Member("Critic", AgentRole.CRITIC, Agent.DEFAULT_STRATEGY));

    private final AgentRepository agentRepository;
    private final AgentTaskScoreRepository scoreRepository;
    private final AgentActionRepository actionRepository;
    private final JdbcTemplate jdbc;
    private final LiveFeed liveFeed;
    private final ApplicationEventPublisher events;
    private final Map<String, AgentWorker> workers;

    public AgentRegistry(AgentRepository agentRepository, AgentTaskScoreRepository scoreRepository,
                         AgentActionRepository actionRepository, JdbcTemplate jdbc, LiveFeed liveFeed,
                         ApplicationEventPublisher events, List<AgentWorker> workers) {
        this.agentRepository = agentRepository;
        this.scoreRepository = scoreRepository;
        this.actionRepository = actionRepository;
        this.jdbc = jdbc;
        this.liveFeed = liveFeed;
        this.events = events;
        this.workers = workers.stream().collect(Collectors.toMap(w -> key(w.role(), w.strategy()), Function.identity()));
        for (Member member : TEAM) {
            if (!this.workers.containsKey(key(member.role(), member.strategy()))) {
                throw new IllegalStateException("No worker bean for " + member.name());
            }
        }
    }

    public AgentWorker workerFor(Agent agent) {
        AgentWorker worker = workers.get(key(agent.getRole(), agent.getStrategy()));
        if (worker == null) {
            throw new IllegalStateException("No worker for " + agent.getRole() + "/" + agent.getStrategy());
        }
        return worker;
    }

    /** Idempotent: creates the team the first time a workspace needs it. */
    @Transactional
    public void ensureTeam(UUID workspaceId) {
        // a transaction-scoped lock per workspace, so two first requests at once cannot seed two teams
        jdbc.queryForList("select pg_advisory_xact_lock(hashtext(?::text))", workspaceId.toString());
        if (agentRepository.existsByWorkspaceId(workspaceId)) {
            return;
        }
        for (Member member : TEAM) {
            Agent agent = new Agent();
            agent.setWorkspaceId(workspaceId);
            agent.setName(member.name());
            agent.setRole(member.role());
            agent.setStrategy(member.strategy());
            agentRepository.save(agent);
            for (TaskType type : TaskType.forRole(member.role())) {
                scoreRepository.save(new AgentTaskScore(agent.getId(), type, Agent.START_SCORE));
            }
        }
        agentRepository.flush();
        log.info("Seeded agent team for workspace {}", workspaceId);
    }

    /** A copy of the best agent for one task type; it starts at that agent's score for the type. */
    @Transactional
    public Agent spawnSpecialist(Agent base, TaskType type, double startScore) {
        Agent specialist = new Agent();
        specialist.setWorkspaceId(base.getWorkspaceId());
        specialist.setName(base.getName() + " specialist (" + type.name() + ")");
        specialist.setRole(base.getRole());
        specialist.setStrategy(base.getStrategy());
        specialist.setSpecialty(type.name());
        specialist.setScore(startScore);
        agentRepository.saveAndFlush(specialist);
        scoreRepository.saveAndFlush(new AgentTaskScore(specialist.getId(), type, startScore));
        publish(specialist);
        log.info("Spawned {} in workspace {}", specialist.getName(), base.getWorkspaceId());
        return specialist;
    }

    /** Sends the agent card (with scores and open actions) to the live feed. */
    public void publish(Agent agent) {
        liveFeed.publish(agent.getWorkspaceId(), LiveFeed.AGENTS, "AGENT_UPDATED", toResponse(agent));
    }

    /** Sends an action's new state to the live agent feed. */
    public void publishAction(AgentAction action) {
        String agentName = agentRepository.findById(action.getAgentId()).map(Agent::getName).orElse(null);
        liveFeed.publish(action.getWorkspaceId(), LiveFeed.ACTIONS, "ACTION_UPDATED",
                AgentDtos.ActionResponse.from(action, agentName));
        events.publishEvent(new ActionChangedEvent(action.getId(), action.getWorkspaceId(), action.getStatus(),
                action.getTaskType(), action.getSummary(), agentName));
    }

    public AgentResponse toResponse(Agent agent) {
        long open = actionRepository.countByAgent(agent.getWorkspaceId(), OPEN).stream()
                .filter(row -> agent.getId().equals(row[0]))
                .mapToLong(row -> (Long) row[1])
                .sum();
        return AgentResponse.from(agent, scoreRepository.findByAgentId(agent.getId()), open);
    }

    static final EnumSet<ActionStatus> OPEN =
            EnumSet.of(ActionStatus.QUEUED, ActionStatus.WAITING_APPROVAL, ActionStatus.RUNNING);

    private static String key(AgentRole role, String strategy) {
        return role + "/" + strategy;
    }
}
