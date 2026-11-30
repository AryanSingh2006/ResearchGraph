package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.agent.AgentRules.Decision;
import com.researchgraph.agent.AgentRules.Verdict;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class AgentRulesTest {

    /** retire below 0.35 after 3 rated actions, spawn after 2 requests (the demo values) */
    private static final AgentProperties PROPS = new AgentProperties(0.35, 3, 2, 0, Duration.ZERO, true);

    private final Agent keywordLinker = agent(AgentRole.LINKER, "keyword", null);
    private final Agent embeddingLinker = agent(AgentRole.LINKER, "embedding", null);

    @Test
    void keepsAnAgentThatIsNotWeakOrNotRatedEnough() {
        assertThat(decide(keywordLinker, 0.40, 5, List.of(embeddingLinker)).verdict()).isEqualTo(Verdict.KEEP);
        assertThat(decide(keywordLinker, 0.10, 2, List.of(embeddingLinker)).verdict()).isEqualTo(Verdict.KEEP);
    }

    @Test
    void retiresAWeakAgentWhenAnotherStrategyCanDoTheTask() {
        Decision decision = decide(keywordLinker, 0.30, 3, List.of(embeddingLinker));

        assertThat(decision.verdict()).isEqualTo(Verdict.RETIRE);
    }

    @Test
    void mergesAWeakSpecialistIntoTheStrongestAgentWithTheSameStrategy() {
        Agent reader = agent(AgentRole.READER, Agent.DEFAULT_STRATEGY, null);
        Agent otherReader = agent(AgentRole.READER, Agent.DEFAULT_STRATEGY, null);
        Agent specialist = agent(AgentRole.READER, Agent.DEFAULT_STRATEGY, "SUMMARISE");

        Decision decision = AgentRules.afterReward(specialist, TaskType.SUMMARISE, 0.30, 4,
                List.of(reader, otherReader, specialist),
                Map.of(reader.getId(), 0.6, otherReader.getId(), 0.8), PROPS);

        assertThat(decision.verdict()).isEqualTo(Verdict.MERGE);
        assertThat(decision.mergeInto()).isEqualTo(otherReader.getId());
    }

    @Test
    void neverRemovesTheLastAgentForATaskType() {
        Agent critic = agent(AgentRole.CRITIC, Agent.DEFAULT_STRATEGY, null);
        embeddingLinker.setState(AgentState.RETIRED);

        assertThat(AgentRules.afterReward(critic, TaskType.COMPARE_RESULTS, 0.05, 10, List.of(keywordLinker), Map.of(), PROPS)
                .verdict()).isEqualTo(Verdict.KEEP);
        assertThat(decide(keywordLinker, 0.05, 10, List.of(embeddingLinker)).verdict()).isEqualTo(Verdict.KEEP);
    }

    @Test
    void aSpecialistForAnotherTaskTypeDoesNotCountAsABackup() {
        Agent reader = agent(AgentRole.READER, Agent.DEFAULT_STRATEGY, null);
        Agent otherSpecialist = agent(AgentRole.READER, "other", "FIND_SOURCES");

        assertThat(AgentRules.afterReward(reader, TaskType.SUMMARISE, 0.1, 5, List.of(otherSpecialist), Map.of(), PROPS)
                .verdict()).isEqualTo(Verdict.KEEP);
    }

    @Test
    void canTakeSkipsPausedRetiredAndOtherSpecialties() {
        Agent specialist = agent(AgentRole.READER, Agent.DEFAULT_STRATEGY, "SUMMARISE");
        assertThat(AgentRules.canTake(specialist, TaskType.SUMMARISE)).isTrue();
        assertThat(AgentRules.canTake(keywordLinker, TaskType.SUMMARISE)).isFalse();

        keywordLinker.setState(AgentState.PAUSED);
        assertThat(AgentRules.canTake(keywordLinker, TaskType.SUGGEST_LINKS)).isFalse();
        assertThat(AgentRules.canDo(keywordLinker, TaskType.SUGGEST_LINKS)).isTrue();
        keywordLinker.setState(AgentState.RETIRED);
        assertThat(AgentRules.canDo(keywordLinker, TaskType.SUGGEST_LINKS)).isFalse();
    }

    @Test
    void spawnsOnceAfterEnoughRepeats() {
        List<Agent> team = List.of(keywordLinker, embeddingLinker);

        assertThat(AgentRules.shouldSpawn(TaskType.SUGGEST_LINKS, 1, team, PROPS)).isFalse();
        assertThat(AgentRules.shouldSpawn(TaskType.SUGGEST_LINKS, 2, team, PROPS)).isTrue();

        Agent specialist = agent(AgentRole.LINKER, "embedding", "SUGGEST_LINKS");
        assertThat(AgentRules.shouldSpawn(TaskType.SUGGEST_LINKS, 5, List.of(keywordLinker, specialist), PROPS)).isFalse();
        specialist.setState(AgentState.RETIRED);
        assertThat(AgentRules.shouldSpawn(TaskType.SUGGEST_LINKS, 5, List.of(keywordLinker, specialist), PROPS)).isTrue();
    }

    private static Decision decide(Agent agent, double score, int rated, List<Agent> others) {
        return AgentRules.afterReward(agent, TaskType.SUGGEST_LINKS, score, rated, others, Map.of(), PROPS);
    }

    private static Agent agent(AgentRole role, String strategy, String specialty) {
        Agent agent = new Agent();
        ReflectionTestUtils.setField(agent, "id", UUID.randomUUID());
        agent.setRole(role);
        agent.setStrategy(strategy);
        agent.setSpecialty(specialty);
        return agent;
    }
}
