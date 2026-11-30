package com.researchgraph.agent;

/**
 * Reward values and the score update. The score is an exponential moving average, so recent results count
 * more and a weak agent can recover: new = 0.8 * old + 0.2 * reward.
 */
public final class Scoring {

    public static final double KEEP = 0.8;
    public static final double LEARN = 0.2;

    public static final double SUCCESS = 1.0;
    public static final double ACCEPTED = 1.0;
    public static final double EDITED = 0.6;
    public static final double FAILURE = 0.2;
    public static final double REJECTED = 0.0;

    private Scoring() {
    }

    public static double next(double oldScore, double reward) {
        if (reward < 0 || reward > 1) {
            throw new IllegalArgumentException("reward must be between 0 and 1, was " + reward);
        }
        return KEEP * oldScore + LEARN * reward;
    }

    /** Reward for a finished action whose result is known right away. */
    public static double forOutcome(boolean success, boolean redirected) {
        if (!success) {
            return FAILURE;
        }
        return redirected ? EDITED : SUCCESS;
    }
}
