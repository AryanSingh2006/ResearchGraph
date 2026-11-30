package com.researchgraph.agent.workers;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.agent.workers.MetricComparison.Result;
import com.researchgraph.agent.workers.MetricComparison.Verdict;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TextMathsTest {

    @Test
    void chunksCutAtSentencesAndStopAtTheLimit() {
        String sentence = "Dropout drops units at random during training. ";
        String text = sentence.repeat(400);

        List<String> chunks = TextMaths.chunks(text, 1000, 3);
        assertThat(chunks).hasSize(3);
        assertThat(chunks).allSatisfy(chunk -> {
            assertThat(chunk.length()).isLessThanOrEqualTo(1000);
            assertThat(chunk).endsWith(".");
        });
        assertThat(TextMaths.chunks("Short text.", 1000, 3)).containsExactly("Short text.");
    }

    @Test
    void clusteringGroupsSimilarVectorsAndLeavesLonersOut() {
        List<float[]> vectors = List.of(
                new float[]{1, 0.1f, 0}, new float[]{0.9f, 0.2f, 0}, new float[]{1, 0, 0.1f},
                new float[]{0, 1, 0.1f}, new float[]{0.1f, 0.9f, 0},
                new float[]{0, 0, 1});

        List<List<Integer>> groups = TextMaths.averageLinkage(vectors, 0.8);
        assertThat(groups).hasSize(2);
        assertThat(groups).anySatisfy(group -> assertThat(group).containsExactlyInAnyOrder(0, 1, 2));
        assertThat(groups).anySatisfy(group -> assertThat(group).containsExactlyInAnyOrder(3, 4));
        assertThat(TextMaths.averageLinkage(vectors, 0.999)).isEmpty();
    }

    /** The similarities measured with nomic-embed-text on the real pages (ARCHITECTURE.md section 9). */
    @Test
    void realSimilaritiesGiveTwoTopicsAtTheConfiguredCutOff() {
        // dropout wiki, overfitting, regularization, make_moons, arXiv dropout, JMLR dropout, question
        double[][] measured = {
                {1, .74, .77, .60, .78, .92, .70},
                {.74, 1, .82, .64, .73, .77, .59},
                {.77, .82, 1, .70, .72, .72, .59},
                {.60, .64, .70, 1, .65, .59, .71},
                {.78, .73, .72, .65, 1, .79, .64},
                {.92, .77, .72, .59, .79, 1, .67},
                {.70, .59, .59, .71, .64, .67, 1}};

        List<List<Integer>> groups = TextMaths.averageLinkage(vectorsWith(measured), 0.77);

        assertThat(groups).hasSize(2);
        assertThat(groups).anySatisfy(group -> assertThat(group).containsExactlyInAnyOrder(0, 4, 5));
        assertThat(groups).anySatisfy(group -> assertThat(group).containsExactlyInAnyOrder(1, 2));
        // the old 0.65 cut-off lumps dropout and overfitting pages into one big topic
        assertThat(TextMaths.averageLinkage(vectorsWith(measured), 0.65))
                .anySatisfy(group -> assertThat(group).containsExactlyInAnyOrder(0, 1, 2, 4, 5));
    }

    /** Vectors whose cosine similarities equal the given matrix (Cholesky factor of the Gram matrix). */
    private static List<float[]> vectorsWith(double[][] gram) {
        int n = gram.length;
        double[][] factor = new double[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = 0; j <= i; j++) {
                double sum = gram[i][j];
                for (int k = 0; k < j; k++) {
                    sum -= factor[i][k] * factor[j][k];
                }
                factor[i][j] = i == j ? Math.sqrt(sum) : sum / factor[j][j];
            }
        }
        List<float[]> vectors = new java.util.ArrayList<>();
        for (double[] row : factor) {
            float[] vector = new float[n];
            for (int k = 0; k < n; k++) {
                vector[k] = (float) row[k];
            }
            vectors.add(vector);
        }
        return vectors;
    }

    @Test
    void cleansSmallModelAnswers() {
        assertThat(TextMaths.cleanName("\"Topic: Dropout methods.\"\nSome extra line", 60)).isEqualTo("Dropout methods");
        assertThat(TextMaths.cleanName("**Regularisation**", 60)).isEqualTo("Regularisation");
        assertThat(TextMaths.cleanSentence("Answer:  They both   study dropout.", 100)).isEqualTo("They both study dropout.");
        assertThat(TextMaths.keywordName(List.of("Dropout training", "Dropout in neural training"))).isEqualTo("Dropout Training Neural");
    }

    @Test
    void criticVerdicts() {
        Result partly = MetricComparison.compare(
                Map.of("accuracy", 0.95, "error", 0.05, "f1", "0.9", "note", "n/a"),
                Map.of("accuracy", 0.94, "error", 0.08, "loss", 0.3),
                0.05);
        assertThat(partly.verdict()).isEqualTo(Verdict.PARTLY_REPRODUCED);
        assertThat(partly.rows()).extracting(MetricComparison.Row::metric).containsExactly("accuracy", "error");
        assertThat(partly.rows().get(0).withinTolerance()).isTrue();
        assertThat(partly.rows().get(1).withinTolerance()).isFalse();
        assertThat(partly.onlyReported()).containsExactly("f1");
        assertThat(partly.onlyObtained()).containsExactly("loss");

        assertThat(MetricComparison.compare(Map.of("acc", 0.9), Map.of("acc", "0.91"), 0.05).verdict())
                .isEqualTo(Verdict.REPRODUCED);
        assertThat(MetricComparison.compare(Map.of("acc", 0.9), Map.of("acc", 0.5), 0.05).verdict())
                .isEqualTo(Verdict.NOT_REPRODUCED);
        assertThat(MetricComparison.compare(Map.of("acc", 0.9), Map.of("loss", 0.5), 0.05).comparable()).isFalse();
    }
}
