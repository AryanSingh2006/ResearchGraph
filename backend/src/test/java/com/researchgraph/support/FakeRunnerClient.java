package com.researchgraph.support;

import com.researchgraph.experiment.runner.RunnerClient;
import com.researchgraph.experiment.runner.RunnerUnavailableException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * Stand-in runner for tests. Runs succeed with fixed metrics unless outcomes were queued with fail(...) or
 * whenRun(...); every request is recorded, and it can be switched off like the fake model.
 */
public class FakeRunnerClient implements RunnerClient {

    public static final Map<String, Object> METRICS =
            Map.of("test_accuracy", 0.83, "generalization_gap", 0.15, "test_loss", 1.03, "train_accuracy", 0.98);
    public static final Map<String, String> PACKAGES = Map.of("numpy", "2.2.6", "scikit-learn", "1.6.1",
            "scipy", "1.15.3", "pandas", "2.2.3", "matplotlib", "3.10.3");

    public final List<RunRequest> requests = new CopyOnWriteArrayList<>();
    public volatile boolean unavailable;
    private final Deque<Function<RunRequest, RunOutcome>> next = new ArrayDeque<>();
    public volatile CheckResult checkResult = new CheckResult(true, null, List.of("json", "numpy"));

    @Override
    public Map<String, String> packages() {
        failIfOff();
        return PACKAGES;
    }

    @Override
    public CheckResult check(String script) {
        failIfOff();
        return checkResult;
    }

    @Override
    public synchronized RunOutcome run(RunRequest request, Consumer<LogLine> onLog) {
        failIfOff();
        requests.add(request);
        Function<RunRequest, RunOutcome> outcome = next.pollFirst();
        RunOutcome result = outcome != null ? outcome.apply(request) : success(METRICS);
        onLog.accept(new LogLine("stdout", "params: " + request.params()));
        if (result.stderrTail() != null && !result.stderrTail().isEmpty()) {
            result.stderrTail().lines().forEach(line -> onLog.accept(new LogLine("stderr", line)));
        }
        return result;
    }

    /** The next run fails with this stderr (the last line is the exception, like a Python traceback). */
    public synchronized void fail(String stderr) {
        next.addLast(request -> new RunOutcome(1, false, null, 40, environment(), null, "[err] " + stderr, stderr));
    }

    public synchronized void timeOut() {
        next.addLast(request -> new RunOutcome(-9, true, null, 120_000, environment(), null, "", ""));
    }

    public synchronized void whenRun(Function<RunRequest, RunOutcome> outcome) {
        next.addLast(outcome);
    }

    public static RunOutcome success(Map<String, Object> metrics) {
        return new RunOutcome(0, false, new LinkedHashMap<>(metrics), 300, environment(), null, "done\n", "");
    }

    public synchronized void reset() {
        unavailable = false;
        requests.clear();
        next.clear();
        checkResult = new CheckResult(true, null, List.of("json", "numpy"));
    }

    private static Map<String, Object> environment() {
        return Map.of("python", "3.11.13", "packages", PACKAGES);
    }

    private void failIfOff() {
        if (unavailable) {
            throw new RunnerUnavailableException("The fake runner is switched off");
        }
    }
}
