package com.researchgraph.llm;

/**
 * The model could not answer: not running, too slow, model missing, bad key, quota. This is an infrastructure
 * problem, not a bad answer, so the agent is not rated for it.
 */
public class LlmUnavailableException extends RuntimeException {

    public LlmUnavailableException(String message) {
        super(message);
    }

    public LlmUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
