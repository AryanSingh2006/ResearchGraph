package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.experiment.ExperimentDtos.Suggestion;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SuggestionServiceTest {

    private final ScriptTemplates templates = new ScriptTemplates();
    private final SuggestionService service = new SuggestionService(templates);

    private Experiment experiment() {
        Experiment experiment = new Experiment();
        experiment.setTemplate(ScriptTemplates.DROPOUT_TWO_MOONS);
        return experiment;
    }

    private ExperimentRun run(Map<String, Object> params, Map<String, Object> metrics) {
        ExperimentRun run = new ExperimentRun();
        run.setParams(templates.resolve(templates.get(ScriptTemplates.DROPOUT_TWO_MOONS), params));
        run.setMetrics(metrics);
        run.setStatus(RunStatus.SUCCEEDED);
        return run;
    }

    @Test
    void nothingBeforeASuccessfulRun() {
        ExperimentRun failed = run(Map.of(), null);
        failed.setStatus(RunStatus.FAILED);
        assertThat(service.suggest(experiment(), List.of(failed))).isEmpty();
    }

    @Test
    void moreSeedsFirstThenOverfittingThenSweeps() {
        List<Suggestion> suggestions = service.suggest(experiment(),
                List.of(run(Map.of("dropout", 0.5), Map.of("generalization_gap", 0.2))));

        assertThat(suggestions).hasSize(SuggestionService.MAX_SUGGESTIONS);
        assertThat(suggestions.get(0).kind()).isEqualTo("seeds");
        assertThat(suggestions.get(0).changes()).containsEntry("seed", 1);
        assertThat(suggestions.get(1).kind()).isEqualTo("overfitting");
        assertThat(suggestions.get(1).changes()).containsEntry("dropout", 0.7);
        assertThat(suggestions.subList(2, 5)).extracting(Suggestion::kind).containsOnly("sweep");
    }

    @Test
    void underfittingAsksForLongerTrainingAndTriedSettingsAreSkipped() {
        List<Suggestion> suggestions = service.suggest(experiment(), List.of(
                run(Map.of("dropout", 0.0), Map.of("train_accuracy", 0.8, "test_accuracy", 0.79)),
                run(Map.of("dropout", 0.2, "seed", 1), Map.of()),
                run(Map.of("dropout", 0.2, "seed", 2), Map.of()),
                run(Map.of("dropout", 0.2), Map.of("train_accuracy", 0.8, "test_accuracy", 0.79))));

        assertThat(suggestions).extracting(Suggestion::kind).doesNotContain("seeds").contains("underfitting");
        assertThat(suggestions.stream().filter(s -> s.kind().equals("underfitting")).findFirst().orElseThrow()
                .changes()).containsEntry("epochs", 800);
        assertThat(suggestions).noneMatch(s -> Double.valueOf(0.0).equals(((Number) s.params().get("dropout")).doubleValue())
                && ((Number) s.params().get("seed")).intValue() == 0);
    }
}
