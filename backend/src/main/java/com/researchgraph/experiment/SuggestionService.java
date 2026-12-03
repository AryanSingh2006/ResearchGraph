package com.researchgraph.experiment;

import com.researchgraph.experiment.ExperimentDtos.Suggestion;
import com.researchgraph.experiment.ScriptTemplates.ParamSpec;
import com.researchgraph.experiment.ScriptTemplates.Template;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Next-best experiments, from plain rules on the runs so far (no model, so the list is the same every time):
 * repeat with more seeds until there are three, try the template's sweep values one setting at a time, add dropout
 * when the train-test gap is large, train longer when the model underfits. Settings already tried are skipped.
 */
@Component
public class SuggestionService {

    static final int SEEDS_WANTED = 3;
    static final double LARGE_GAP = 0.10;
    static final double SMALL_GAP = 0.03;
    static final int MAX_SUGGESTIONS = 5;

    private final ScriptTemplates templates;

    public SuggestionService(ScriptTemplates templates) {
        this.templates = templates;
    }

    public List<Suggestion> suggest(Experiment experiment, List<ExperimentRun> runs) {
        Optional<Template> found = templates.find(experiment.getTemplate());
        ExperimentRun base = null;
        for (ExperimentRun run : runs) {
            if (run.getStatus() == RunStatus.SUCCEEDED) {
                base = run;
            }
        }
        if (found.isEmpty() || base == null) {
            return List.of();
        }
        Template template = found.get();
        Set<Map<String, Object>> tried = new HashSet<>();
        runs.stream().filter(run -> run.getStatus() != RunStatus.CANCELLED).forEach(run -> tried.add(normal(run.getParams())));
        List<Suggestion> suggestions = new ArrayList<>();
        Map<String, Object> params = base.getParams();

        seeds(template, runs, base).ifPresent(suggestions::add);
        gap(template, base).ifPresent(suggestions::add);
        for (ParamSpec spec : template.params()) {
            for (Number value : spec.sweep()) {
                if (!sameNumber(value, params.get(spec.name()))) {
                    suggestions.add(change(template, params, spec.name(), value, "sweep",
                            "Compare " + spec.name() + " " + params.get(spec.name()) + " with " + value
                                    + ", everything else the same"));
                }
            }
        }
        List<Suggestion> fresh = new ArrayList<>();
        Set<Map<String, Object>> seen = new HashSet<>(tried);
        for (Suggestion suggestion : suggestions) {
            if (seen.add(normal(suggestion.params()))) {
                fresh.add(suggestion);
            }
            if (fresh.size() == MAX_SUGGESTIONS) {
                break;
            }
        }
        return fresh;
    }

    private Optional<Suggestion> seeds(Template template, List<ExperimentRun> runs, ExperimentRun base) {
        if (template.param("seed").isEmpty()) {
            return Optional.empty();
        }
        Map<String, Object> withoutSeed = new LinkedHashMap<>(normal(base.getParams()));
        withoutSeed.remove("seed");
        Set<Double> seeds = new HashSet<>();
        double highest = 0;
        for (ExperimentRun run : runs) {
            Map<String, Object> other = new LinkedHashMap<>(normal(run.getParams()));
            Object seed = other.remove("seed");
            if (seed instanceof Number number) {
                highest = Math.max(highest, number.doubleValue());
                if (run.getStatus() == RunStatus.SUCCEEDED && other.equals(withoutSeed)) {
                    seeds.add(number.doubleValue());
                }
            }
        }
        if (seeds.size() >= SEEDS_WANTED) {
            return Optional.empty();
        }
        int next = (int) highest + 1;
        return Optional.of(change(template, base.getParams(), "seed", next, "seeds",
                "Only " + seeds.size() + " seed" + (seeds.size() == 1 ? "" : "s") + " so far with these settings; "
                        + "results can change from seed to seed, so repeat with seed " + next + " before drawing conclusions"));
    }

    private Optional<Suggestion> gap(Template template, ExperimentRun base) {
        Map<String, Object> metrics = base.getMetrics();
        if (metrics == null) {
            return Optional.empty();
        }
        Double gap = number(metrics.get("generalization_gap"));
        Double train = number(metrics.get("train_accuracy"));
        if (gap == null && train != null && number(metrics.get("test_accuracy")) != null) {
            gap = train - number(metrics.get("test_accuracy"));
        }
        if (gap == null) {
            return Optional.empty();
        }
        Map<String, Object> params = base.getParams();
        Optional<ParamSpec> dropout = template.param("dropout");
        if (gap > LARGE_GAP && dropout.isPresent() && params.get("dropout") instanceof Number current) {
            Optional<Number> higher = dropout.get().sweep().stream()
                    .filter(value -> value.doubleValue() > current.doubleValue()).findFirst();
            if (higher.isPresent()) {
                return Optional.of(change(template, params, "dropout", higher.get(), "overfitting",
                        String.format("Train accuracy is %.2f above test accuracy, which points to overfitting; "
                                + "try more dropout (%s)", gap, higher.get())));
            }
        }
        Optional<ParamSpec> epochs = template.param("epochs");
        if (gap < SMALL_GAP && train != null && train < 0.95 && epochs.isPresent()
                && params.get("epochs") instanceof Number current) {
            int longer = (int) Math.min(epochs.get().max(), current.doubleValue() * 2);
            if (longer > current.intValue()) {
                return Optional.of(change(template, params, "epochs", longer, "underfitting",
                        String.format("Train accuracy is only %.2f and close to test accuracy, so the model may "
                                + "underfit; train twice as long", train)));
            }
        }
        return Optional.empty();
    }

    private Suggestion change(Template template, Map<String, Object> base, String name, Number value, String kind,
                              String reason) {
        Map<String, Object> changes = Map.of(name, value);
        Map<String, Object> merged = new LinkedHashMap<>(base);
        merged.put(name, value);
        return new Suggestion(kind, changes, templates.resolve(template, merged), reason);
    }

    /** Settings as numbers that compare equal whether they were stored as 1 or 1.0. */
    private static Map<String, Object> normal(Map<String, Object> params) {
        Map<String, Object> normal = new LinkedHashMap<>();
        params.forEach((key, value) -> normal.put(key, value instanceof Number number ? number.doubleValue() : value));
        return normal;
    }

    private static boolean sameNumber(Number a, Object b) {
        return b instanceof Number number && Objects.equals(a.doubleValue(), number.doubleValue());
    }

    private static Double number(Object value) {
        return value instanceof Number number ? number.doubleValue() : null;
    }
}
