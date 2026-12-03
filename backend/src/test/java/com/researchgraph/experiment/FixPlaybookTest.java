package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ErrorClassifier.Classification;
import com.researchgraph.experiment.FixPlaybook.Proposal;
import com.researchgraph.experiment.FixSteps.Applied;
import com.researchgraph.experiment.ScriptTemplates.Template;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;

class FixPlaybookTest {

    private static final Set<String> ALLOWED = Set.of("numpy", "scikit-learn", "scipy");
    private final ScriptTemplates templates = new ScriptTemplates();
    private final Template template = templates.get(ScriptTemplates.DROPOUT_TWO_MOONS);

    private ExperimentRun run(Map<String, Object> params, String script) {
        ExperimentRun run = new ExperimentRun();
        run.setParams(templates.resolve(template, params));
        run.setScript(script);
        run.setPackages(List.of("numpy"));
        return run;
    }

    private Optional<Proposal> propose(ErrorClass errorClass, String signature, ExperimentRun run) {
        Classification error = ErrorClassifier.fromStored(errorClass, signature, signature);
        return FixPlaybook.propose(error, run, Optional.of(template), ALLOWED);
    }

    @Test
    void installsAllowedPackagesOnly() {
        assertThat(propose(ErrorClass.MISSING_PACKAGE, "No module named scipy", run(Map.of(), "x")).orElseThrow()
                .steps()).containsExactly(FixSteps.install("scipy"));
        assertThat(propose(ErrorClass.MISSING_PACKAGE, "No module named torch", run(Map.of(), "x"))).isEmpty();
        assertThat(propose(ErrorClass.MISSING_PACKAGE, "Package not allowed: torch", run(Map.of(), "x"))).isEmpty();
    }

    @Test
    void timeoutsAndMemoryShrinkTheRun() {
        assertThat(propose(ErrorClass.TIMEOUT, "Run timed out", run(Map.of("epochs", 400), "x")).orElseThrow().steps())
                .containsExactly(FixSteps.setParam("epochs", 100));
        assertThat(propose(ErrorClass.TIMEOUT, "Run timed out", run(Map.of("epochs", 10, "n_samples", 50), "x")))
                .isEmpty();
        assertThat(propose(ErrorClass.CONFIG_ERROR, "Out of memory", run(Map.of(), "x")).orElseThrow().steps())
                .containsExactly(FixSteps.setParam("n_samples", 200));
        assertThat(propose(ErrorClass.CONFIG_ERROR, "KeyError: seed", run(Map.of(), "x")).orElseThrow().steps())
                .containsExactly(FixSteps.setParam("seed", 0));
        assertThat(propose(ErrorClass.UNKNOWN, "ZeroDivisionError: division by zero", run(Map.of(), "x"))).isEmpty();
    }

    @Test
    void removedNumpyAliasesAreReplacedInTheScript() {
        ExperimentRun run = run(Map.of(), "import numpy as np\na = np.float(1)\nb = np.float64(2)\n");
        Proposal proposal = propose(ErrorClass.VERSION_CONFLICT, "module numpy has no attribute float", run).orElseThrow();

        Applied applied = FixSteps.apply(proposal.steps(), run, Optional.of(template), ALLOWED, templates);

        assertThat(applied.script()).contains("a = float(1)").contains("np.float64(2)");
        assertThat(applied.changesScript()).isTrue();
    }

    @Test
    void stepsAreCheckedWhenApplied() {
        ExperimentRun run = run(Map.of(), "print(1)");
        Applied applied = FixSteps.apply(List.of(FixSteps.install("scipy"), FixSteps.setParam("dropout", 0.2)), run,
                Optional.of(template), ALLOWED, templates);
        assertThat(applied.packages()).containsExactly("numpy", "scipy");
        assertThat(applied.params()).containsEntry("dropout", 0.2);
        assertThat(applied.changesScript()).isFalse();

        assertThatThrownBy(() -> FixSteps.apply(List.of(FixSteps.install("torch")), run, Optional.of(template),
                ALLOWED, templates)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> FixSteps.apply(List.of(FixSteps.setParam("dropout", 3)), run, Optional.of(template),
                ALLOWED, templates)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> FixSteps.apply(List.of(FixSteps.replaceRegex("missing", "x")), run,
                Optional.of(template), ALLOWED, templates)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> FixSteps.apply(List.of(Map.of("action", "rm -rf")), run, Optional.of(template),
                ALLOWED, templates)).isInstanceOf(ApiException.class);
    }
}
