package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.experiment.ErrorClassifier.Classification;
import com.researchgraph.experiment.runner.RunnerClient.RunOutcome;
import org.junit.jupiter.api.Test;

class ErrorClassifierTest {

    private static Classification failed(String stderr) {
        return ErrorClassifier.classify(new RunOutcome(1, false, null, 10, null, null, "", stderr), 120);
    }

    @Test
    void missingModuleGivesThePackageToInstall() {
        Classification error = failed("Traceback (most recent call last):\n  File \"/tmp/rg-1/script.py\", line 2\n"
                + "ModuleNotFoundError: No module named 'sklearn.datasets'");

        assertThat(error.errorClass()).isEqualTo(ErrorClass.MISSING_PACKAGE);
        assertThat(error.signature()).isEqualTo("No module named sklearn");
        assertThat(error.details()).containsEntry("package", "scikit-learn");
    }

    @Test
    void versionProblems() {
        assertThat(failed("AttributeError: module 'numpy' has no attribute 'float'").signature())
                .isEqualTo("module numpy has no attribute float");
        Classification importError = failed("ImportError: cannot import name 'joblib' from 'sklearn.externals'");
        assertThat(importError.errorClass()).isEqualTo(ErrorClass.VERSION_CONFLICT);
        assertThat(importError.signature()).isEqualTo("cannot import name joblib from sklearn.externals");
    }

    @Test
    void dataConfigAndUnknown() {
        Classification data = failed("FileNotFoundError: [Errno 2] No such file or directory: '/home/ada/data/train.csv'");
        assertThat(data.errorClass()).isEqualTo(ErrorClass.DATA_NOT_FOUND);
        assertThat(data.signature()).isEqualTo("No such file: train.csv");

        assertThat(failed("KeyError: 'epochs'").details()).containsEntry("key", "epochs");
        assertThat(failed("ValueError: n_samples=12 should be >= 20").signature())
                .isEqualTo("ValueError: n_samples=N should be >= N");
        assertThat(failed("MemoryError").signature()).isEqualTo("Out of memory");
        Classification unknown = failed("ZeroDivisionError: division by zero");
        assertThat(unknown.errorClass()).isEqualTo(ErrorClass.UNKNOWN);
        assertThat(unknown.signature()).isEqualTo("ZeroDivisionError: division by zero");
        assertThat(failed("").signature()).isEqualTo("Exit code N");
    }

    @Test
    void timeoutsAndRefusedPackages() {
        assertThat(ErrorClassifier.classify(new RunOutcome(-9, true, null, 120_000, null, null, "", ""), 120)
                .errorClass()).isEqualTo(ErrorClass.TIMEOUT);
        Classification refused = ErrorClassifier.classify(
                new RunOutcome(-1, false, null, 0, null, "Package not allowed: torch", "", ""), 120);
        assertThat(refused.errorClass()).isEqualTo(ErrorClass.MISSING_PACKAGE);
        assertThat(refused.details()).containsEntry("allowed", "false");
    }

    @Test
    void storedSignaturesGiveTheirDetailsBack() {
        assertThat(ErrorClassifier.fromStored(ErrorClass.MISSING_PACKAGE, "No module named PIL", null).details())
                .containsEntry("package", "pillow");
        assertThat(ErrorClassifier.fromStored(ErrorClass.VERSION_CONFLICT, "module numpy has no attribute int", null)
                .details()).containsEntry("attribute", "int");
        assertThat(ErrorClassifier.fromStored(ErrorClass.CONFIG_ERROR, "Out of memory", null).details())
                .containsEntry("kind", "memory");
    }
}
