package com.researchgraph.experiment;

import com.researchgraph.common.ApiException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * Built-in experiment scripts. The Planner fills in a template instead of writing code, because a small local model
 * does not write reliable Python. Every template lists its settings with type and range, so a "what if" run or a
 * fix can only change a setting to a value the script was made for.
 */
@Component
public class ScriptTemplates {

    public enum Kind { INT, DOUBLE }

    /** sweep: values worth trying for the next-best-experiment suggestions (empty when sweeping makes no sense). */
    public record ParamSpec(String name, Kind kind, double min, double max, Number defaultValue, String description,
                            List<Number> sweep) {

        /** The value as this setting's type, or null when it is not a number in range. */
        public Number coerce(Object value) {
            double number;
            if (value instanceof Number n) {
                number = n.doubleValue();
            } else if (value instanceof String text) {
                try {
                    number = Double.parseDouble(text.trim());
                } catch (NumberFormatException e) {
                    return null;
                }
            } else {
                return null;
            }
            if (Double.isNaN(number) || number < min || number > max) {
                return null;
            }
            if (kind == Kind.INT) {
                return number == Math.rint(number) ? (Number) (int) number : null;
            }
            return number;
        }

        public String range() {
            return kind == Kind.INT ? (int) min + " to " + (int) max : min + " to " + max;
        }
    }

    public record Template(String name, String title, String description, String script, List<ParamSpec> params,
                           List<String> packages, List<String> keywords) {

        public Optional<ParamSpec> param(String name) {
            return params.stream().filter(spec -> spec.name().equals(name)).findFirst();
        }

        public Map<String, Object> defaults() {
            Map<String, Object> defaults = new LinkedHashMap<>();
            params.forEach(spec -> defaults.put(spec.name(), spec.defaultValue()));
            return defaults;
        }
    }

    public static final String DROPOUT_TWO_MOONS = "dropout_two_moons";

    private static final int MAX_FREE_PARAMS = 30;

    private final Map<String, Template> templates = new LinkedHashMap<>();

    public ScriptTemplates() {
        templates.put(DROPOUT_TWO_MOONS, new Template(DROPOUT_TWO_MOONS,
                "Dropout on two-moons",
                "A small numpy network (2 hidden layers) trained on a noisy two-moons training set with a chosen "
                        + "dropout rate; reports train and test accuracy, the gap between them and the test loss.",
                load("samples/dropout-two-moons/dropout_two_moons.py"),
                List.of(
                        new ParamSpec("dropout", Kind.DOUBLE, 0, 0.9, 0.5, "share of hidden units dropped while training",
                                List.of(0.0, 0.2, 0.5, 0.7)),
                        new ParamSpec("hidden_units", Kind.INT, 4, 512, 128, "units per hidden layer",
                                List.of(32, 128, 256)),
                        new ParamSpec("epochs", Kind.INT, 10, 5000, 400, "full passes over the training set", List.of()),
                        new ParamSpec("learning_rate", Kind.DOUBLE, 0.0001, 0.5, 0.01, "Adam step size", List.of()),
                        new ParamSpec("noise", Kind.DOUBLE, 0, 1, 0.3, "noise added to the points", List.of()),
                        new ParamSpec("n_samples", Kind.INT, 50, 5000, 400, "points in total", List.of()),
                        new ParamSpec("train_fraction", Kind.DOUBLE, 0.05, 0.9, 0.2, "share of points used for training",
                                List.of()),
                        new ParamSpec("seed", Kind.INT, 0, 1_000_000, 0, "random seed", List.of())),
                List.of("numpy", "scikit-learn"),
                List.of("dropout", "two-moons", "two moons", "moons", "overfitting", "regularization", "regularisation")));
    }

    public List<Template> all() {
        return List.copyOf(templates.values());
    }

    public Optional<Template> find(String name) {
        return Optional.ofNullable(name == null ? null : templates.get(name));
    }

    public Template get(String name) {
        return find(name).orElseThrow(() -> ApiException.badRequest("Unknown template '" + name + "'; known: "
                + String.join(", ", templates.keySet())));
    }

    /** Best template for a free-text title or question, by keyword hits; the first template when nothing matches. */
    public Template match(String text) {
        String lower = text == null ? "" : text.toLowerCase(Locale.ROOT);
        Template best = null;
        long bestHits = 0;
        for (Template template : templates.values()) {
            long hits = template.keywords().stream().filter(lower::contains).count();
            if (best == null || hits > bestHits) {
                best = template;
                bestHits = hits;
            }
        }
        return best;
    }

    /**
     * Defaults plus the requested values. Unknown names or values out of range are refused with one message
     * listing every problem.
     */
    public Map<String, Object> resolve(Template template, Map<String, Object> requested) {
        Map<String, Object> params = template.defaults();
        List<String> problems = new ArrayList<>();
        if (requested != null) {
            requested.forEach((name, value) -> {
                Optional<ParamSpec> spec = template.param(name);
                if (spec.isEmpty()) {
                    problems.add("unknown setting '" + name + "'");
                    return;
                }
                Number coerced = spec.get().coerce(value);
                if (coerced == null) {
                    problems.add(name + " must be " + (spec.get().kind() == Kind.INT ? "a whole number" : "a number")
                            + " from " + spec.get().range());
                } else {
                    params.put(name, coerced);
                }
            });
        }
        if (!problems.isEmpty()) {
            throw ApiException.badRequest("Invalid settings for " + template.name() + ": " + String.join("; ", problems));
        }
        return params;
    }

    /** The settings of a script the user wrote: no schema, so only plain values and a size limit. */
    public Map<String, Object> resolveFree(Map<String, Object> current, Map<String, Object> requested) {
        Map<String, Object> params = new LinkedHashMap<>(current == null ? Map.of() : current);
        if (requested != null) {
            requested.forEach((name, value) -> {
                boolean plain = value == null || value instanceof Number || value instanceof Boolean
                        || (value instanceof String text && text.length() <= 200);
                if (!plain || name.length() > 64) {
                    throw ApiException.badRequest("Setting '" + name + "' must be a number, true/false or a short text");
                }
                params.put(name, value);
            });
        }
        if (params.size() > MAX_FREE_PARAMS) {
            throw ApiException.badRequest("At most " + MAX_FREE_PARAMS + " settings");
        }
        return params;
    }

    private static String load(String path) {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Missing built-in script " + path, e);
        }
    }
}
