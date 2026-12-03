package com.researchgraph.experiment.runner;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/** The backend's view of the Python runner service (runner/). */
public interface RunnerClient {

    /** Allowlisted packages the runner can provide, name to version. */
    Map<String, String> packages();

    /** Parses the script without running it. */
    CheckResult check(String script);

    /** Runs the script and calls onLog for every output line while it runs. Blocks until the run is over. */
    RunOutcome run(RunRequest request, Consumer<LogLine> onLog);

    record CheckResult(boolean ok, String error, List<String> imports) {
    }

    record RunRequest(UUID runId, String script, Map<String, Object> params, List<String> packages,
                      int timeoutSeconds, int memoryMb) {
    }

    record LogLine(String stream, String line) {
    }

    /**
     * exitCode -1 with an error means the runner refused before starting (for example a package not on the
     * allowlist). log holds the output lines, cut to the configured size.
     */
    record RunOutcome(int exitCode, boolean timedOut, Map<String, Object> metrics, long durationMs,
                      Map<String, Object> environment, String error, String log, String stderrTail) {

        public boolean succeeded() {
            return exitCode == 0 && !timedOut && error == null;
        }
    }
}
