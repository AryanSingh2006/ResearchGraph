package com.researchgraph.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.Test;

class ScoringTest {

    @Test
    void movingAverageOfRewards() {
        assertThat(Scoring.next(0.5, Scoring.SUCCESS)).isCloseTo(0.6, within(1e-9));
        assertThat(Scoring.next(0.5, Scoring.REJECTED)).isCloseTo(0.4, within(1e-9));
        assertThat(Scoring.next(0.5, Scoring.EDITED)).isCloseTo(0.52, within(1e-9));
        assertThat(Scoring.next(0.5, Scoring.FAILURE)).isCloseTo(0.44, within(1e-9));
    }

    @Test
    void recentResultsCountMoreAndAWeakAgentCanRecover() {
        double score = 0.5;
        for (int i = 0; i < 3; i++) {
            score = Scoring.next(score, Scoring.REJECTED);
        }
        assertThat(score).isCloseTo(0.256, within(1e-9));
        for (int i = 0; i < 5; i++) {
            score = Scoring.next(score, Scoring.SUCCESS);
        }
        assertThat(score).isGreaterThan(0.75);
    }

    @Test
    void outcomeRewards() {
        assertThat(Scoring.forOutcome(true, false)).isEqualTo(1.0);
        assertThat(Scoring.forOutcome(true, true)).isEqualTo(0.6);
        assertThat(Scoring.forOutcome(false, false)).isEqualTo(0.2);
        assertThat(Scoring.forOutcome(false, true)).isEqualTo(0.2);
    }

    @Test
    void rewardMustBeBetweenZeroAndOne() {
        assertThatThrownBy(() -> Scoring.next(0.5, 1.5)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Scoring.next(0.5, -0.1)).isInstanceOf(IllegalArgumentException.class);
    }
}
