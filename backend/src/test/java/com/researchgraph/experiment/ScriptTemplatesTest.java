package com.researchgraph.experiment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ScriptTemplates.Template;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ScriptTemplatesTest {

    private final ScriptTemplates templates = new ScriptTemplates();
    private final Template dropout = templates.get(ScriptTemplates.DROPOUT_TWO_MOONS);

    @Test
    void theSampleScriptShipsInsideTheJar() {
        assertThat(dropout.script()).contains("RG_PARAMS_FILE").contains("RG_METRICS_FILE").contains("make_moons");
        assertThat(PackageNames.needed(List.of("numpy", "sklearn.datasets", "json", "torch"), dropout.packages().stream()
                .collect(java.util.stream.Collectors.toSet()))).containsExactly("numpy", "scikit-learn");
    }

    @Test
    void settingsAreFilledCheckedAndTyped() {
        Map<String, Object> params = templates.resolve(dropout, Map.of("dropout", "0.2", "epochs", 50.0));

        assertThat(params).containsEntry("dropout", 0.2).containsEntry("epochs", 50).containsEntry("hidden_units", 128);
        assertThatThrownBy(() -> templates.resolve(dropout, Map.of("epochs", 2.5, "colour", 1, "dropout", 0.95)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("epochs must be a whole number")
                .hasMessageContaining("unknown setting 'colour'")
                .hasMessageContaining("dropout must be a number from 0.0 to 0.9");
    }

    @Test
    void freeSettingsOnlyTakePlainValues() {
        assertThat(templates.resolveFree(Map.of("a", 1), Map.of("b", "x"))).containsEntry("a", 1).containsEntry("b", "x");
        assertThatThrownBy(() -> templates.resolveFree(Map.of(), Map.of("a", List.of(1))))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void matchesByKeywords() {
        assertThat(templates.match("Does dropout reduce overfitting?").name()).isEqualTo("dropout_two_moons");
    }
}
