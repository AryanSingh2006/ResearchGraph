package com.researchgraph.agent;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.AgentWorker.WorkResult;
import com.researchgraph.demo.DemoAccounts;
import com.researchgraph.llm.LlmUnavailableException;
import com.researchgraph.ratelimit.AiQuota;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Runs agent actions, each on its own virtual thread: claim (QUEUED -> RUNNING, short transaction), work (the worker,
 * no transaction around it; it writes through AgentTx), finish (DONE / FAILED + reward, short transaction).
 * A model outage fails the action without a reward.
 */
@Slf4j
@Service
public class AgentRunner {

    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final TransactionTemplate tx;
    private final AgentActionRepository actionRepository;
    private final AgentRepository agentRepository;
    private final AgentRegistry registry;
    private final RewardService rewardService;
    private final AgentProperties properties;
    private final DemoAccounts demoAccounts;
    private final AiQuota aiQuota;

    public AgentRunner(PlatformTransactionManager transactionManager, AgentActionRepository actionRepository,
                       AgentRepository agentRepository, AgentRegistry registry, RewardService rewardService,
                       AgentProperties properties, DemoAccounts demoAccounts, AiQuota aiQuota) {
        this.tx = new TransactionTemplate(transactionManager);
        // always a fresh transaction, also when called from another transaction's afterCommit
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.actionRepository = actionRepository;
        this.agentRepository = agentRepository;
        this.registry = registry;
        this.rewardService = rewardService;
        this.properties = properties;
        this.demoAccounts = demoAccounts;
        this.aiQuota = aiQuota;
    }

    /** Starts the action once the caller's transaction has committed, so the new row is visible. */
    public void dispatchAfterCommit(UUID actionId) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    dispatch(actionId);
                }
            });
        } else {
            dispatch(actionId);
        }
    }

    void dispatch(UUID actionId) {
        if (properties.runInline()) {
            run(actionId);
        } else {
            executor.execute(() -> run(actionId));
        }
    }

    void run(UUID actionId) {
        try {
            Boolean claimed = tx.execute(status -> claim(actionId));
            if (!Boolean.TRUE.equals(claimed)) {
                return;
            }
            pauseForDemo();
            WorkResult result;
            try {
                // no transaction around the work: LLM calls are slow and must not hold a database connection
                AgentAction action = actionRepository.findById(actionId).orElseThrow();
                Agent agent = agentRepository.findById(action.getAgentId()).orElseThrow();
                // model calls for a demo workspace count against the demo's own, smaller allowance
                try (AiQuota.Scope ignored = demoAccounts.demoOwnerOf(action.getWorkspaceId())
                        .map(aiQuota::forDemoAccount).orElse(() -> { })) {
                    result = registry.workerFor(agent).work(action, agent);
                }
            } catch (LlmUnavailableException e) {
                log.warn("Agent action {}: language model unavailable: {}", actionId, e.getMessage());
                result = WorkResult.failedNoReward(payload("error", e.getMessage(), "infrastructure", true));
            } catch (RuntimeException e) {
                log.warn("Agent action {} failed", actionId, e);
                result = WorkResult.failed(payload("error", String.valueOf(e.getMessage())));
            }
            WorkResult finalResult = result;
            tx.executeWithoutResult(status -> finish(actionId, finalResult));
        } catch (RuntimeException e) {
            log.error("Agent action {} could not be run", actionId, e);
        }
    }

    private boolean claim(UUID actionId) {
        AgentAction action = actionRepository.findForUpdate(actionId).orElse(null);
        if (action == null || action.getStatus() != ActionStatus.QUEUED) {
            return false;
        }
        Agent agent = agentRepository.findById(action.getAgentId()).orElse(null);
        if (agent == null || agent.getState() == AgentState.RETIRED) {
            action.setStatus(ActionStatus.FAILED);
            action.setResult(payload("reason", "The agent was retired before it could start"));
            action.setFinishedAt(Instant.now());
            registry.publishAction(actionRepository.saveAndFlush(action));
            return false;
        }
        if (agent.getState() == AgentState.PAUSED) {
            // stays QUEUED; resume dispatches it again
            return false;
        }
        action.setStatus(ActionStatus.RUNNING);
        action.setStartedAt(Instant.now());
        agent.setState(AgentState.RUNNING);
        actionRepository.saveAndFlush(action);
        agentRepository.saveAndFlush(agent);
        registry.publishAction(action);
        registry.publish(agent);
        return true;
    }

    private void finish(UUID actionId, WorkResult result) {
        AgentAction action = actionRepository.findById(actionId).orElseThrow();
        action.setStatus(result.success() ? ActionStatus.DONE : ActionStatus.FAILED);
        action.setResult(result.result());
        action.setFinishedAt(Instant.now());
        Double reward = result.rewardLater() ? null : Scoring.forOutcome(result.success(), action.isRedirected());
        action.setReward(reward);
        actionRepository.saveAndFlush(action);

        Agent agent = agentRepository.findById(action.getAgentId()).orElseThrow();
        if (agent.getState() == AgentState.RUNNING
                && actionRepository.countByAgentIdAndStatusAndIdNot(agent.getId(), ActionStatus.RUNNING, actionId) == 0) {
            agent.setState(AgentState.IDLE);
            agentRepository.saveAndFlush(agent);
        }
        registry.publishAction(action);
        if (reward != null) {
            rewardService.reward(agent.getId(), action.getTaskType(), reward);
        } else {
            registry.publish(agent);
        }
    }

    private void pauseForDemo() {
        if (properties.simulatedDelay().isZero()) {
            return;
        }
        try {
            Thread.sleep(properties.simulatedDelay());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /**
     * After a restart: work that was running when the server stopped is marked FAILED (interrupted, no reward),
     * and anything still QUEUED is started again.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void recover() {
        List<UUID> queued = tx.execute(status -> {
            for (AgentAction action : actionRepository.findByStatus(ActionStatus.RUNNING)) {
                action.setStatus(ActionStatus.FAILED);
                action.setResult(payload("interrupted", true, "reason", "The server restarted while this was running"));
                action.setFinishedAt(Instant.now());
            }
            for (Agent agent : agentRepository.findByState(AgentState.RUNNING)) {
                agent.setState(AgentState.IDLE);
            }
            return actionRepository.findByStatus(ActionStatus.QUEUED).stream().map(AgentAction::getId).toList();
        });
        if (queued != null && !queued.isEmpty()) {
            log.info("Restarting {} queued agent actions", queued.size());
            queued.forEach(this::dispatch);
        }
    }

    @PreDestroy
    void shutdown() {
        executor.shutdown();
    }
}
