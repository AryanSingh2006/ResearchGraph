package com.researchgraph.agent.workers;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Turns text into lowercase keywords: stop words and pure numbers removed (years from reference lists made papers
 * look related), a light plural strip ("networks" -> "network").
 */
public final class TextFeatures {

    private static final Set<String> STOP_WORDS = Set.of(
            "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had", "not",
            "but", "its", "into", "than", "then", "they", "their", "there", "which", "what", "when", "where", "who",
            "how", "why", "can", "could", "will", "would", "should", "may", "also", "more", "most", "such", "these",
            "those", "our", "your", "you", "use", "used", "using", "about", "over", "only", "other", "some", "any",
            "all", "each", "been", "being", "between", "does", "did", "very", "via", "per", "etc", "here", "page");

    private TextFeatures() {
    }

    public static List<String> tokens(String text) {
        if (text == null || text.isBlank()) {
            return List.of();
        }
        return Arrays.stream(text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
                .filter(word -> word.length() >= 3 && !STOP_WORDS.contains(word) && !word.chars().allMatch(Character::isDigit))
                .map(TextFeatures::stem)
                .toList();
    }

    private static String stem(String word) {
        return word.length() > 4 && word.endsWith("s") && !word.endsWith("ss")
                ? word.substring(0, word.length() - 1)
                : word;
    }
}
