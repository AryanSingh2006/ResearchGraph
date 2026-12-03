package com.researchgraph.experiment;

import com.researchgraph.experiment.ErrorClassifier.Classification;
import com.researchgraph.experiment.ScriptTemplates.ParamSpec;
import com.researchgraph.experiment.ScriptTemplates.Template;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Fixes we know how to make without a language model, one rule per error class. A proposal is a list of steps
 * (see FixSteps); when no rule fits, the Debugger asks the model or gives up.
 */
public final class FixPlaybook {

    public record Proposal(String description, List<Map<String, Object>> steps) {
    }

    /** numpy aliases removed in numpy 1.24: np.float -> float and so on. */
    private static final Set<String> REMOVED_NUMPY_ALIASES = Set.of("float", "int", "bool", "object", "complex", "str");

    private FixPlaybook() {
    }

    public static Optional<Proposal> propose(Classification error, ExperimentRun run, Optional<Template> template,
                                             Set<String> available) {
        Map<String, String> details = error.details();
        return switch (error.errorClass()) {
            case MISSING_PACKAGE -> {
                String name = details.get("package");
                if ("false".equals(details.get("allowed")) || name == null || !available.contains(name)
                        || run.getPackages().contains(name)) {
                    yield Optional.empty();
                }
                yield Optional.of(new Proposal("Install " + name + " from the allowlist",
                        List.of(FixSteps.install(name))));
            }
            case VERSION_CONFLICT -> {
                String module = details.get("module");
                String attribute = details.get("attribute");
                if ("numpy".equals(module) && attribute != null && REMOVED_NUMPY_ALIASES.contains(attribute)) {
                    yield Optional.of(new Proposal("Use the built-in " + attribute + " instead of numpy." + attribute
                            + ", which newer numpy versions removed",
                            List.of(FixSteps.replaceRegex("\\b(?:np|numpy)\\." + attribute + "(?![\\w])", attribute))));
                }
                yield Optional.empty();
            }
            case CONFIG_ERROR -> {
                if (template.isEmpty()) {
                    yield Optional.empty();
                }
                if ("memory".equals(details.get("kind"))) {
                    yield halve(template.get(), run, "n_samples", "Use half as many data points so the run fits in memory")
                            .or(() -> halve(template.get(), run, "hidden_units", "Use a smaller network so the run fits in memory"));
                }
                String key = details.get("key");
                Optional<ParamSpec> spec = key == null ? Optional.empty() : template.get().param(key);
                if (spec.isPresent()) {
                    yield Optional.of(new Proposal("Pass the missing setting " + key + " with its default value",
                            List.of(FixSteps.setParam(key, spec.get().defaultValue()))));
                }
                yield Optional.empty();
            }
            case TIMEOUT -> template.flatMap(found -> quarter(found, run, "epochs",
                            "Train for a quarter of the epochs so the run finishes in time")
                    .or(() -> quarter(found, run, "n_samples", "Use a quarter of the data points so the run finishes in time")));
            case DATA_NOT_FOUND, UNKNOWN -> Optional.empty();
        };
    }

    private static Optional<Proposal> halve(Template template, ExperimentRun run, String name, String description) {
        return shrink(template, run, name, 2, description);
    }

    private static Optional<Proposal> quarter(Template template, ExperimentRun run, String name, String description) {
        return shrink(template, run, name, 4, description);
    }

    private static Optional<Proposal> shrink(Template template, ExperimentRun run, String name, int factor,
                                             String description) {
        Optional<ParamSpec> spec = template.param(name);
        if (spec.isEmpty() || !(run.getParams().get(name) instanceof Number current)) {
            return Optional.empty();
        }
        int next = (int) Math.max(spec.get().min(), Math.floor(current.doubleValue() / factor));
        if (next >= current.doubleValue()) {
            return Optional.empty();
        }
        return Optional.of(new Proposal(description, List.of(FixSteps.setParam(name, next))));
    }
}
