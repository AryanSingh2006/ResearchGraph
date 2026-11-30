package com.researchgraph.agent;

import com.researchgraph.agent.AgentRules.Decision;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Applies a reward to one agent for one task type, refreshes the agent card numbers and then checks the
 * retire / merge rules for that task type.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RewardService {

    private final AgentRepository agentRepository;
    private final AgentTaskScoreRepository scoreRepository;
    private final AgentActionRepository actionRepository;
    private final AgentRegistry registry;
    private final AgentProperties properties;

    @Transactional
    public void reward(UUID agentId, TaskType type, double reward) {
        Agent agent = agentRepository.findById(agentId).orElse(null);
        if (agent == null) {
            return;
        }
        AgentTaskScore score = scoreRepository.findForUpdate(agentId, type)
                .orElseGet(() -> new AgentTaskScore(agentId, type, Agent.START_SCORE));
        score.setScore(Scoring.next(score.getScore(), reward));
        score.setRatedCount(score.getRatedCount() + 1);
        scoreRepository.saveAndFlush(score);

        // the agent card shows the average over its task types
        List<AgentTaskScore> all = scoreRepository.findByAgentId(agentId);
        agent.setScore(all.stream().mapToDouble(AgentTaskScore::getScore).average().orElse(Agent.START_SCORE));
        agent.setRatedActions(all.stream().mapToInt(AgentTaskScore::getRatedCount).sum());

        List<Agent> team = agentRepository.findByWorkspaceId(agent.getWorkspaceId());
        Map<UUID, Double> teamScores = scoreRepository
                .findByAgentIdInAndTaskType(team.stream().map(Agent::getId).toList(), type).stream()
                .collect(Collectors.toMap(AgentTaskScore::getAgentId, AgentTaskScore::getScore));
        Decision decision = AgentRules.afterReward(agent, type, score.getScore(), score.getRatedCount(),
                team, teamScores, properties);

        switch (decision.verdict()) {
            case RETIRE -> {
                agent.setState(AgentState.RETIRED);
                log.info("Retired {} ({} score {} after {} rated)", agent.getName(), type, score.getScore(),
                        score.getRatedCount());
            }
            case MERGE -> {
                agent.setState(AgentState.RETIRED);
                agent.setMergedInto(decision.mergeInto());
                agentRepository.saveAndFlush(agent);
                actionRepository.reassign(agentId, decision.mergeInto());
                agentRepository.findById(decision.mergeInto()).ifPresent(registry::publish);
                log.info("Merged {} into {}", agent.getName(), decision.mergeInto());
            }
            case KEEP -> {
            }
        }
        agentRepository.saveAndFlush(agent);
        registry.publish(agent);
    }
}
