package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.support.PostgresTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

class AgentRepositoryTest extends PostgresTestBase {

    @Autowired
    private AgentRepository agentRepository;

    @Autowired
    private AgentActionRepository actionRepository;

    private UUID workspaceId;

    @BeforeEach
    void setUp() {
        workspaceId = newWorkspace().getId();
    }

    @Test
    void newAgentStartsIdleWithNeutralScore() {
        Agent reader = agentRepository.saveAndFlush(agent("Reader", AgentRole.READER, Agent.START_SCORE, AgentState.IDLE));
        flushAndClear();

        Agent loaded = agentRepository.findById(reader.getId()).orElseThrow();
        assertThat(loaded.getState()).isEqualTo(AgentState.IDLE);
        assertThat(loaded.getScore()).isEqualTo(0.5);
        assertThat(loaded.getRatedActions()).isZero();
    }

    @Test
    void listsCandidatesBestScoreFirstAndSkipsRetired() {
        Agent weak = agentRepository.saveAndFlush(agent("Debugger A", AgentRole.DEBUGGER, 0.4, AgentState.IDLE));
        Agent strong = agentRepository.saveAndFlush(agent("Debugger B", AgentRole.DEBUGGER, 0.9, AgentState.RUNNING));
        agentRepository.saveAndFlush(agent("Debugger C", AgentRole.DEBUGGER, 0.95, AgentState.RETIRED));
        agentRepository.saveAndFlush(agent("Reader", AgentRole.READER, 0.99, AgentState.IDLE));

        assertThat(agentRepository.findByWorkspaceIdAndRoleAndStateNotOrderByScoreDesc(
                workspaceId, AgentRole.DEBUGGER, AgentState.RETIRED))
                .extracting(Agent::getId)
                .containsExactly(strong.getId(), weak.getId());
    }

    @Test
    void approvalQueueReturnsWaitingActionsOldestFirst() {
        Agent planner = agentRepository.saveAndFlush(agent("Planner", AgentRole.PLANNER, 0.5, AgentState.RUNNING));
        AgentAction first = actionRepository.saveAndFlush(action(planner, ActionStatus.WAITING_APPROVAL));
        AgentAction second = actionRepository.saveAndFlush(action(planner, ActionStatus.WAITING_APPROVAL));
        actionRepository.saveAndFlush(action(planner, ActionStatus.DONE));
        flushAndClear();

        assertThat(actionRepository.findByWorkspaceIdAndStatusOrderByCreatedAtAsc(workspaceId, ActionStatus.WAITING_APPROVAL))
                .extracting(AgentAction::getId)
                .containsExactly(first.getId(), second.getId());
        assertThat(actionRepository.findById(first.getId()).orElseThrow().getPayload())
                .containsEntry("script", "train.py");
    }

    @Test
    void rejectsRewardAboveOne() {
        Agent planner = agentRepository.saveAndFlush(agent("Planner", AgentRole.PLANNER, 0.5, AgentState.IDLE));
        AgentAction action = action(planner, ActionStatus.DONE);
        action.setReward(1.5);

        assertThatThrownBy(() -> actionRepository.saveAndFlush(action))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private Agent agent(String name, AgentRole role, double score, AgentState state) {
        Agent agent = new Agent();
        agent.setWorkspaceId(workspaceId);
        agent.setName(name);
        agent.setRole(role);
        agent.setScore(score);
        agent.setState(state);
        return agent;
    }

    private AgentAction action(Agent agent, ActionStatus status) {
        AgentAction action = new AgentAction();
        action.setWorkspaceId(workspaceId);
        action.setAgentId(agent.getId());
        action.setTaskType(TaskType.PLAN_EXPERIMENT);
        action.setStatus(status);
        action.setNeedsApproval(true);
        action.setSummary("Run train.py with and without dropout");
        action.setPayload(Map.of("script", "train.py"));
        return action;
    }
}
