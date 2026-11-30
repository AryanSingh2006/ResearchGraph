package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.memory.Fix;
import com.researchgraph.memory.FixRepository;
import com.researchgraph.memory.MemoryEntry;
import com.researchgraph.memory.MemoryEntryRepository;
import com.researchgraph.memory.MemoryOutcome;
import com.researchgraph.support.PostgresTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

class ExperimentMemoryRepositoryTest extends PostgresTestBase {

    private static final String SIGNATURE = "No module named sklearn";

    @Autowired
    private ExperimentRepository experimentRepository;

    @Autowired
    private ExperimentRunRepository runRepository;

    @Autowired
    private FixRepository fixRepository;

    @Autowired
    private MemoryEntryRepository memoryRepository;

    private UUID workspaceId;
    private Experiment experiment;

    @BeforeEach
    void setUp() {
        workspaceId = newWorkspace().getId();
        experiment = new Experiment();
        experiment.setWorkspaceId(workspaceId);
        experiment.setTitle("Dropout on two-moons");
        experiment.setReportedMetrics(Map.of("testError", 0.05));
        experimentRepository.saveAndFlush(experiment);
    }

    @Test
    void failedRunBecomesFixAndMemoryThenRetrySucceeds() {
        ExperimentRun failed = new ExperimentRun();
        failed.setExperimentId(experiment.getId());
        failed.setStatus(RunStatus.FAILED);
        failed.setErrorClass(ErrorClass.MISSING_PACKAGE);
        failed.setErrorMessage("ModuleNotFoundError: " + SIGNATURE);
        runRepository.saveAndFlush(failed);

        Fix fix = new Fix();
        fix.setErrorClass(ErrorClass.MISSING_PACKAGE);
        fix.setErrorSignature(SIGNATURE);
        fix.setDescription("Install scikit-learn");
        fix.setFixSteps(Map.of("pip", List.of("scikit-learn")));
        fix.setFirstRunId(failed.getId());
        fixRepository.saveAndFlush(fix);

        MemoryEntry memory = new MemoryEntry();
        memory.setWorkspaceId(workspaceId);
        memory.setOutcome(MemoryOutcome.FIX);
        memory.setRunId(failed.getId());
        memory.setFixId(fix.getId());
        memory.setSummary("Missing scikit-learn, installed it");
        memoryRepository.saveAndFlush(memory);

        ExperimentRun retry = new ExperimentRun();
        retry.setExperimentId(experiment.getId());
        retry.setParentRunId(failed.getId());
        retry.setAttempt(2);
        retry.setStatus(RunStatus.SUCCEEDED);
        retry.setMetrics(Map.of("accuracyWithDropout", 0.94, "accuracyWithout", 0.91));
        runRepository.saveAndFlush(retry);
        flushAndClear();

        assertThat(fixRepository.findByErrorClassAndErrorSignature(ErrorClass.MISSING_PACKAGE, SIGNATURE))
                .hasValueSatisfying(found -> assertThat(found.getFixSteps()).containsEntry("pip", List.of("scikit-learn")));
        assertThat(memoryRepository.findByRunId(failed.getId()))
                .extracting(MemoryEntry::getFixId)
                .containsExactly(fix.getId());
        assertThat(runRepository.findByExperimentIdOrderByCreatedAtAsc(experiment.getId()))
                .extracting(ExperimentRun::getStatus)
                .containsExactly(RunStatus.FAILED, RunStatus.SUCCEEDED);
        assertThat(runRepository.findById(retry.getId()).orElseThrow().getMetrics())
                .containsEntry("accuracyWithDropout", 0.94);
    }

    @Test
    void fixLibraryKeepsOneEntryPerErrorSignature() {
        fixRepository.saveAndFlush(fix(SIGNATURE));

        assertThatThrownBy(() -> fixRepository.saveAndFlush(fix(SIGNATURE)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsMoreThanThreeAttempts() {
        ExperimentRun run = new ExperimentRun();
        run.setExperimentId(experiment.getId());
        run.setAttempt(ExperimentRun.MAX_ATTEMPTS + 1);

        assertThatThrownBy(() -> runRepository.saveAndFlush(run))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private static Fix fix(String signature) {
        Fix fix = new Fix();
        fix.setErrorClass(ErrorClass.MISSING_PACKAGE);
        fix.setErrorSignature(signature);
        fix.setDescription("Install the missing package");
        return fix;
    }
}
