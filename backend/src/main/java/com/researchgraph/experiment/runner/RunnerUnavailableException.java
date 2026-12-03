package com.researchgraph.experiment.runner;

/** The runner service could not be reached or answered with something we cannot read. */
public class RunnerUnavailableException extends RuntimeException {

    public RunnerUnavailableException(String message) {
        super(message);
    }

    public RunnerUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
