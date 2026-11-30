package com.researchgraph.agent.workers;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;

/** Shared pair search for both Linker strategies; each strategy only supplies the compare function. */
public final class LinkCandidates {

    /** The text of one node as the Linkers see it. body = summary + content (no title, no own URL). */
    public record NodeText(UUID id, String title, String url, String body) {

        String all() {
            return title + " " + (body == null ? "" : body);
        }
    }

    public record Suggestion(UUID sourceId, UUID targetId, String type, double score, String reason) {
    }

    private LinkCandidates() {
    }

    /**
     * Compares every pair once, skips pairs that already have a link in either direction (also rejected ones,
     * so a rejected link is never suggested again) and keeps the best few.
     *
     * @param scope if not empty, only pairs touching one of these nodes
     */
    public static List<Suggestion> choose(List<NodeText> nodes, Set<UUID> scope, Set<String> existingPairs,
                                          BiFunction<NodeText, NodeText, Optional<Suggestion>> compare, int max) {
        List<Suggestion> found = new ArrayList<>();
        for (int i = 0; i < nodes.size(); i++) {
            for (int j = i + 1; j < nodes.size(); j++) {
                NodeText a = nodes.get(i);
                NodeText b = nodes.get(j);
                if (!scope.isEmpty() && !scope.contains(a.id()) && !scope.contains(b.id())) {
                    continue;
                }
                if (existingPairs.contains(pairKey(a.id(), b.id()))) {
                    continue;
                }
                compare.apply(a, b).ifPresent(found::add);
            }
        }
        return found.stream()
                .sorted(Comparator.comparingDouble(Suggestion::score).reversed())
                .limit(max)
                .toList();
    }

    /** Same key for A->B and B->A. */
    public static String pairKey(UUID a, UUID b) {
        return a.compareTo(b) < 0 ? a + ":" + b : b + ":" + a;
    }

    static String preview(List<String> words) {
        return String.join(", ", words.stream().sorted().limit(4).toList());
    }
}
