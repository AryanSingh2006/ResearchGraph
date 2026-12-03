package com.researchgraph.experiment;

import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ScriptTemplates.Template;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;

/**
 * What a fix does, as data so it can be stored in the Fix Library and shown before approval:
 * install (an allowlisted package), set_param (a setting, checked against the template) or replace_regex
 * (an edit to the script text; the retry then needs a new approval).
 */
public final class FixSteps {

    public record Applied(String script, Map<String, Object> params, List<String> packages, boolean changesScript) {
    }

    private static final int MAX_STEPS = 10;
    private static final int MAX_PATTERN = 300;

    private FixSteps() {
    }

    public static Map<String, Object> install(String name) {
        return step("action", "install", "package", name);
    }

    public static Map<String, Object> setParam(String name, Object value) {
        return step("action", "set_param", "name", name, "value", value);
    }

    public static Map<String, Object> replaceRegex(String pattern, String replacement) {
        return step("action", "replace_regex", "pattern", pattern, "replace", replacement);
    }

    /** Applies the steps to a copy of the run's script, settings and packages; refuses steps that are not valid. */
    public static Applied apply(List<Map<String, Object>> steps, ExperimentRun run, Optional<Template> template,
                                Set<String> available, ScriptTemplates templates) {
        if (steps == null || steps.isEmpty() || steps.size() > MAX_STEPS) {
            throw ApiException.badRequest("A fix needs 1 to " + MAX_STEPS + " steps");
        }
        String script = run.getScript();
        Map<String, Object> params = new LinkedHashMap<>(run.getParams());
        List<String> packages = new ArrayList<>(run.getPackages());
        Map<String, Object> changedParams = new LinkedHashMap<>();
        boolean changesScript = false;
        for (Map<String, Object> step : steps) {
            String action = String.valueOf(step.get("action"));
            switch (action) {
                case "install" -> {
                    String name = String.valueOf(step.get("package"));
                    if (!available.contains(name)) {
                        throw ApiException.badRequest("Package not on the allowlist: " + name);
                    }
                    if (!packages.contains(name)) {
                        packages.add(name);
                    }
                }
                case "set_param" -> changedParams.put(String.valueOf(step.get("name")), step.get("value"));
                case "replace_regex" -> {
                    String pattern = String.valueOf(step.get("pattern"));
                    String replacement = String.valueOf(step.getOrDefault("replace", ""));
                    if (pattern.length() > MAX_PATTERN) {
                        throw ApiException.badRequest("Pattern too long");
                    }
                    String changed;
                    try {
                        changed = Pattern.compile(pattern).matcher(script).replaceAll(
                                java.util.regex.Matcher.quoteReplacement(replacement));
                    } catch (PatternSyntaxException e) {
                        throw ApiException.badRequest("Invalid pattern: " + e.getDescription());
                    }
                    if (changed.equals(script)) {
                        throw ApiException.badRequest("The pattern does not occur in the script: " + pattern);
                    }
                    script = changed;
                    changesScript = true;
                }
                default -> throw ApiException.badRequest("Unknown fix step '" + action + "'");
            }
        }
        if (!changedParams.isEmpty()) {
            Map<String, Object> merged = new LinkedHashMap<>(params);
            merged.putAll(changedParams);
            params = template.isPresent() ? templates.resolve(template.get(), merged)
                    : templates.resolveFree(params, changedParams);
        }
        return new Applied(script, params, List.copyOf(packages), changesScript);
    }

    private static Map<String, Object> step(Object... keysAndValues) {
        Map<String, Object> step = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            step.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return step;
    }
}
