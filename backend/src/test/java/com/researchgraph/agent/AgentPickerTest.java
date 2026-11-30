package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.agent.AgentPicker.Candidate;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AgentPickerTest {

    private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");
    private final Random noExplore = new Random(1);

    @Test
    void highestTaskTypeScoreWins() {
        Candidate weak = candidate(0.4, 0, T0);
        Candidate strong = candidate(0.7, 3, T0.plusSeconds(5));

        assertThat(AgentPicker.pick(List.of(weak, strong), 0, noExplore)).contains(strong.agentId());
    }

    @Test
    void tiesGoToFewerOpenActionsThenTheOldest() {
        Candidate busy = candidate(0.5, 2, T0);
        Candidate free = candidate(0.5, 0, T0.plusSeconds(5));
        Candidate freeButNewer = candidate(0.5, 0, T0.plusSeconds(9));

        assertThat(AgentPicker.pick(List.of(busy, freeButNewer, free), 0, noExplore)).contains(free.agentId());
    }

    @Test
    void noCandidatesMeansNobody() {
        assertThat(AgentPicker.pick(List.of(), 0, noExplore)).isEmpty();
    }

    @Test
    void exploringSometimesPicksAWeakerAgent() {
        Candidate weak = candidate(0.1, 0, T0);
        Candidate strong = candidate(0.9, 0, T0);
        Random seeded = new Random(42);

        Set<UUID> picked = new HashSet<>();
        for (int i = 0; i < 200; i++) {
            picked.add(AgentPicker.pick(List.of(weak, strong), 0.5, seeded).orElseThrow());
        }
        assertThat(picked).containsExactlyInAnyOrder(weak.agentId(), strong.agentId());

        for (int i = 0; i < 50; i++) {
            assertThat(AgentPicker.pick(List.of(weak, strong), 0, seeded)).contains(strong.agentId());
        }
    }

    private static Candidate candidate(double score, long open, Instant created) {
        return new Candidate(UUID.randomUUID(), score, open, created);
    }
}
