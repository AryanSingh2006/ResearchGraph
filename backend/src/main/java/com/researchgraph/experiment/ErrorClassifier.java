package com.researchgraph.experiment;

import com.researchgraph.experiment.runner.RunnerClient.RunOutcome;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Sorts a failed run into an error class and a short, normalised signature such as "No module named sklearn".
 * The signature is what the Fix Library is keyed on, so paths, numbers and quotes are removed to let the same
 * error from another run or workspace match.
 */
public final class ErrorClassifier {

    public record Classification(ErrorClass errorClass, String signature, String message, Map<String, String> details) {
    }

    private static final Pattern EXCEPTION_LINE =
            Pattern.compile("^([A-Za-z_][\\w.]*(?:Error|Exception|Exit|Interrupt))(?::\\s*(.*))?$");
    private static final Pattern NO_MODULE = Pattern.compile("No module named '?([\\w.]+)'?");
    private static final Pattern CANNOT_IMPORT = Pattern.compile("cannot import name '?(\\w+)'? from '?([\\w.]+)'?");
    private static final Pattern NO_ATTRIBUTE = Pattern.compile("module '?([\\w.]+)'? has no attribute '?(\\w+)'?");
    private static final Pattern NO_FILE = Pattern.compile("No such file or directory:?\\s*'?([^'\\n]*)'?");
    private static final Pattern KEY = Pattern.compile("^'?([^']*)'?$");
    private static final Pattern NOT_ALLOWED = Pattern.compile("Package not allowed: ([\\w.\\-]+)");
    private static final Pattern PATH = Pattern.compile("(?:[A-Za-z]:)?(?:[\\\\/][\\w.\\-]+)+[\\\\/]([\\w.\\-]+)");
    private static final Pattern NUMBER = Pattern.compile("\\b\\d+(?:\\.\\d+)?\\b");
    private static final Pattern HEX = Pattern.compile("\\b0x[0-9a-fA-F]+\\b");
    private static final int MAX_SIGNATURE = 200;

    private ErrorClassifier() {
    }

    public static Classification classify(RunOutcome outcome, int timeoutSeconds) {
        if (outcome.timedOut()) {
            return new Classification(ErrorClass.TIMEOUT, "Run timed out",
                    "The run took longer than " + timeoutSeconds + " seconds and was stopped", Map.of());
        }
        if (outcome.error() != null) {
            Matcher notAllowed = NOT_ALLOWED.matcher(outcome.error());
            if (notAllowed.find()) {
                return new Classification(ErrorClass.MISSING_PACKAGE, "Package not allowed: " + notAllowed.group(1),
                        outcome.error(), details("package", notAllowed.group(1), "allowed", "false"));
            }
        }
        String stderr = outcome.stderrTail() == null ? "" : outcome.stderrTail();
        String type = null;
        String message = "";
        List<String> lines = stderr.lines().map(String::strip).filter(line -> !line.isEmpty()).toList();
        for (int i = lines.size() - 1; i >= 0; i--) {
            Matcher exception = EXCEPTION_LINE.matcher(lines.get(i));
            if (exception.matches()) {
                type = exception.group(1);
                message = exception.group(2) == null ? "" : exception.group(2).strip();
                break;
            }
        }
        String shortType = type == null ? null : type.substring(type.lastIndexOf('.') + 1);

        if ("MemoryError".equals(shortType) || (type == null && (outcome.exitCode() == 137 || outcome.exitCode() == -9))) {
            return new Classification(ErrorClass.CONFIG_ERROR, "Out of memory",
                    "The script ran out of memory", details("kind", "memory"));
        }
        if (type != null) {
            Matcher noModule = NO_MODULE.matcher(message);
            if (("ModuleNotFoundError".equals(shortType) || "ImportError".equals(shortType)) && noModule.find()) {
                String module = noModule.group(1).split("\\.")[0];
                return new Classification(ErrorClass.MISSING_PACKAGE, "No module named " + module, message,
                        details("module", module, "package", PackageNames.forModule(module)));
            }
            Matcher cannotImport = CANNOT_IMPORT.matcher(message);
            if ("ImportError".equals(shortType) && cannotImport.find()) {
                return new Classification(ErrorClass.VERSION_CONFLICT,
                        "cannot import name " + cannotImport.group(1) + " from " + cannotImport.group(2), message,
                        details("name", cannotImport.group(1), "module", cannotImport.group(2)));
            }
            Matcher noAttribute = NO_ATTRIBUTE.matcher(message);
            if ("AttributeError".equals(shortType) && noAttribute.find()) {
                return new Classification(ErrorClass.VERSION_CONFLICT,
                        "module " + noAttribute.group(1) + " has no attribute " + noAttribute.group(2), message,
                        details("module", noAttribute.group(1), "attribute", noAttribute.group(2)));
            }
            Matcher noFile = NO_FILE.matcher(message);
            if ("FileNotFoundError".equals(shortType) || noFile.find()) {
                String file = noFile.find(0) ? baseName(noFile.group(1)) : "";
                return new Classification(ErrorClass.DATA_NOT_FOUND, "No such file: " + file, message,
                        details("file", file));
            }
            if ("KeyError".equals(shortType)) {
                Matcher key = KEY.matcher(message);
                String name = key.matches() ? key.group(1) : message;
                return new Classification(ErrorClass.CONFIG_ERROR, "KeyError: " + normalise(name), message,
                        details("key", name));
            }
            if ("ValueError".equals(shortType) || "TypeError".equals(shortType)) {
                return new Classification(ErrorClass.CONFIG_ERROR, shortType + ": " + normalise(message), message,
                        Map.of());
            }
            return new Classification(ErrorClass.UNKNOWN, shortType + ": " + normalise(message), message, Map.of());
        }
        String reason = outcome.error() != null ? outcome.error() : "Exit code " + outcome.exitCode();
        return new Classification(ErrorClass.UNKNOWN, cut(normalise(reason)), reason, Map.of());
    }

    /**
     * The details of a stored error, read back from its signature (the signature is all that is kept on the run and
     * in the Fix Library). Only what the playbook needs is recovered.
     */
    public static Classification fromStored(ErrorClass errorClass, String signature, String message) {
        String text = signature == null ? "" : signature;
        Map<String, String> details = new LinkedHashMap<>();
        Matcher noModule = NO_MODULE.matcher(text);
        Matcher notAllowed = NOT_ALLOWED.matcher(text);
        Matcher noAttribute = NO_ATTRIBUTE.matcher(text);
        switch (errorClass) {
            case MISSING_PACKAGE -> {
                if (notAllowed.find()) {
                    details.put("package", notAllowed.group(1));
                    details.put("allowed", "false");
                } else if (noModule.find()) {
                    details.put("module", noModule.group(1));
                    details.put("package", PackageNames.forModule(noModule.group(1)));
                }
            }
            case VERSION_CONFLICT -> {
                if (noAttribute.find()) {
                    details.put("module", noAttribute.group(1));
                    details.put("attribute", noAttribute.group(2));
                }
            }
            case CONFIG_ERROR -> {
                if (text.equals("Out of memory")) {
                    details.put("kind", "memory");
                } else if (text.startsWith("KeyError: ")) {
                    details.put("key", text.substring("KeyError: ".length()));
                }
            }
            default -> {
            }
        }
        return new Classification(errorClass, text, message, details);
    }

    /** Removes what differs between two runs of the same error: folders, numbers, addresses and quotes. */
    static String normalise(String text) {
        String result = PATH.matcher(text).replaceAll("$1");
        result = HEX.matcher(result).replaceAll("X");
        result = NUMBER.matcher(result).replaceAll("N");
        result = result.replace("'", "").replace("\"", "").replaceAll("\\s+", " ").strip();
        return cut(result);
    }

    private static String baseName(String path) {
        String trimmed = path.strip();
        int slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
        return slash >= 0 ? trimmed.substring(slash + 1) : trimmed;
    }

    private static String cut(String text) {
        return text.length() <= MAX_SIGNATURE ? text : text.substring(0, MAX_SIGNATURE);
    }

    private static Map<String, String> details(String... keysAndValues) {
        Map<String, String> details = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            details.put(keysAndValues[i], keysAndValues[i + 1]);
        }
        return details;
    }
}
