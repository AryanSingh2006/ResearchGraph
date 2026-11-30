package com.researchgraph.agent.workers;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/**
 * The Critic's exact part: compares the paper's numbers with ours, metric by metric. No LLM involved, so the
 * verdict is always reproducible; the LLM only writes the explanation afterwards.
 */
public final class MetricComparison {

    public enum Verdict { REPRODUCED, PARTLY_REPRODUCED, NOT_REPRODUCED }

    public record Row(String metric, double reported, double obtained, double difference, double relativeDifference,
                      boolean withinTolerance) {
    }

    public record Result(Verdict verdict, List<Row> rows, List<String> onlyReported, List<String> onlyObtained) {

        public boolean comparable() {
            return !rows.isEmpty();
        }

        /** Rows as a small text table for the LLM prompt. */
        public String table() {
            StringBuilder table = new StringBuilder();
            for (Row row : rows) {
                table.append(String.format("- %s: reported %s, obtained %s, difference %+.4f (%.1f%%)%n",
                        row.metric(), row.reported(), row.obtained(), row.difference(), row.relativeDifference() * 100));
            }
            return table.toString();
        }

        public Map<String, Object> toMap() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("verdict", verdict);
            map.put("metrics", rows.stream().map(row -> Map.<String, Object>of(
                    "metric", row.metric(), "reported", row.reported(), "obtained", row.obtained(),
                    "difference", round(row.difference()), "relativeDifference", round(row.relativeDifference()),
                    "withinTolerance", row.withinTolerance())).toList());
            map.put("onlyReported", onlyReported);
            map.put("onlyObtained", onlyObtained);
            return map;
        }
    }

    private MetricComparison() {
    }

    /** Numbers only (also numeric strings like "0.94"); other values are ignored. */
    public static Result compare(Map<String, Object> reported, Map<String, Object> obtained, double tolerance) {
        Map<String, Double> paper = numbers(reported);
        Map<String, Double> ours = numbers(obtained);
        List<Row> rows = new ArrayList<>();
        List<String> onlyReported = new ArrayList<>();
        for (String metric : new TreeSet<>(paper.keySet())) {
            Double obtainedValue = ours.get(metric);
            if (obtainedValue == null) {
                onlyReported.add(metric);
                continue;
            }
            double reportedValue = paper.get(metric);
            double difference = obtainedValue - reportedValue;
            double relative = Math.abs(difference) / Math.max(Math.abs(reportedValue), 1e-9);
            rows.add(new Row(metric, reportedValue, obtainedValue, difference, relative, relative <= tolerance));
        }
        List<String> onlyObtained = new TreeSet<>(ours.keySet()).stream().filter(key -> !paper.containsKey(key)).toList();
        long within = rows.stream().filter(Row::withinTolerance).count();
        Verdict verdict = within == rows.size() ? Verdict.REPRODUCED
                : within == 0 ? Verdict.NOT_REPRODUCED : Verdict.PARTLY_REPRODUCED;
        return new Result(verdict, rows, onlyReported, onlyObtained);
    }

    private static Map<String, Double> numbers(Map<String, Object> values) {
        Map<String, Double> numbers = new LinkedHashMap<>();
        if (values == null) {
            return numbers;
        }
        values.forEach((key, value) -> {
            if (value instanceof Number number) {
                numbers.put(key, number.doubleValue());
            } else if (value instanceof String text) {
                try {
                    numbers.put(key, Double.parseDouble(text.strip()));
                } catch (NumberFormatException ignored) {
                    // not a number: not comparable
                }
            }
        });
        return numbers;
    }

    private static double round(double value) {
        return Math.round(value * 10_000) / 10_000.0;
    }
}
