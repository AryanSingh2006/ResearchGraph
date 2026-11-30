package com.researchgraph.agent.workers;

import com.researchgraph.llm.Vectors;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Pure helpers for the LLM agents: chunking, clustering, cleaning model answers. No Spring, easy to test. */
public final class TextMaths {

    private TextMaths() {
    }

    /**
     * Cuts text into chunks of about maxChars, preferring a paragraph or sentence end near the limit,
     * and keeps at most maxChunks (the start of a paper: title, abstract, introduction).
     */
    public static List<String> chunks(String text, int maxChars, int maxChunks) {
        String clean = text.replace("\r", "").replaceAll("[ \\t]+", " ").replaceAll("\\n{3,}", "\n\n").strip();
        List<String> chunks = new ArrayList<>();
        int start = 0;
        while (start < clean.length() && chunks.size() < maxChunks) {
            int end = Math.min(clean.length(), start + maxChars);
            if (end < clean.length()) {
                int cut = Math.max(clean.lastIndexOf("\n\n", end), clean.lastIndexOf(". ", end) + 1);
                if (cut > start + maxChars / 2) {
                    end = cut;
                }
            }
            chunks.add(clean.substring(start, end).strip());
            start = end;
        }
        return chunks;
    }

    /**
     * Average-linkage clustering: start with one group per item and keep merging the two most similar groups
     * (mean cosine similarity of all their pairs) while that similarity is at least the threshold.
     * Returns only groups with 2 or more items, as index lists.
     * shortcut: O(n^3); fine for the few hundred nodes of a workspace, use pgvector or HDBSCAN beyond that.
     */
    public static List<List<Integer>> averageLinkage(List<float[]> vectors, double threshold) {
        int n = vectors.size();
        double[][] similarity = new double[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                similarity[i][j] = Vectors.cosine(vectors.get(i), vectors.get(j));
                similarity[j][i] = similarity[i][j];
            }
        }
        List<List<Integer>> groups = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            groups.add(new ArrayList<>(List.of(i)));
        }
        while (true) {
            int bestA = -1;
            int bestB = -1;
            double best = threshold;
            for (int a = 0; a < groups.size(); a++) {
                for (int b = a + 1; b < groups.size(); b++) {
                    double average = average(groups.get(a), groups.get(b), similarity);
                    if (average >= best) {
                        best = average;
                        bestA = a;
                        bestB = b;
                    }
                }
            }
            if (bestA < 0) {
                break;
            }
            groups.get(bestA).addAll(groups.remove(bestB));
        }
        return groups.stream().filter(group -> group.size() >= 2).toList();
    }

    private static double average(List<Integer> a, List<Integer> b, double[][] similarity) {
        double sum = 0;
        for (int i : a) {
            for (int j : b) {
                sum += similarity[i][j];
            }
        }
        return sum / (a.size() * b.size());
    }

    /** Fallback topic name: the three most frequent keywords, capitalised. */
    public static String keywordName(List<String> texts) {
        Map<String, Long> counts = texts.stream()
                .flatMap(text -> TextFeatures.tokens(text).stream().distinct())
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        List<String> top = counts.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .limit(3)
                .map(entry -> Character.toUpperCase(entry.getKey().charAt(0)) + entry.getKey().substring(1))
                .toList();
        return top.isEmpty() ? "Group" : String.join(" ", top);
    }

    /** Small models like to add quotes, "Name:" prefixes or a full stop; keep only the name. */
    public static String cleanName(String answer, int maxLength) {
        String line = answer.strip().lines().findFirst().orElse("").strip();
        String clutter = "^[\"'*#\\s]+|[\"'*.\\s]+$";
        line = line.replaceAll(clutter, "");
        line = line.replaceFirst("(?i)^(topic|name|group)( name)?\\s*[:\\-]\\s*", "");
        line = line.replaceAll(clutter, "");
        return line.length() > maxLength ? line.substring(0, maxLength).strip() : line;
    }

    /** One sentence, without "Answer:"-style prefixes, capped. */
    public static String cleanSentence(String answer, int maxLength) {
        String text = answer.strip().replaceFirst("(?i)^(answer|reason|summary)\\s*:\\s*", "").replaceAll("\\s+", " ");
        return text.length() > maxLength ? text.substring(0, maxLength - 3).strip() + "..." : text;
    }
}
