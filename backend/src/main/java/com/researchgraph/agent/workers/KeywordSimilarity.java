package com.researchgraph.agent.workers;

import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Keyword / citation strategy. A node that mentions another node's URL or full title "cites" it (strong, score 1.0).
 * Otherwise two nodes are related when they share enough keywords (Jaccard overlap of their keyword sets).
 */
public final class KeywordSimilarity {

    static final double MIN_JACCARD = 0.15;
    static final int MIN_SHARED = 2;
    static final int MIN_TITLE_LENGTH = 12;

    private KeywordSimilarity() {
    }

    public static Optional<Suggestion> compare(NodeText a, NodeText b) {
        Optional<Suggestion> citation = cites(a, b).or(() -> cites(b, a));
        if (citation.isPresent()) {
            return citation;
        }
        Set<String> keywordsA = new HashSet<>(TextFeatures.tokens(a.all()));
        Set<String> keywordsB = new HashSet<>(TextFeatures.tokens(b.all()));
        Set<String> shared = new HashSet<>(keywordsA);
        shared.retainAll(keywordsB);
        Set<String> union = new HashSet<>(keywordsA);
        union.addAll(keywordsB);
        double jaccard = union.isEmpty() ? 0 : (double) shared.size() / union.size();
        if (shared.size() < MIN_SHARED || jaccard < MIN_JACCARD) {
            return Optional.empty();
        }
        return Optional.of(new Suggestion(a.id(), b.id(), "RELATED", jaccard,
                String.format("Shares keywords (overlap %.2f): %s", jaccard, LinkCandidates.preview(List.copyOf(shared)))));
    }

    /** "from" cites "to" when its text contains to's URL or its full (long enough) title. */
    static Optional<Suggestion> cites(NodeText from, NodeText to) {
        String body = from.body() == null ? "" : from.body().toLowerCase(Locale.ROOT);
        if (body.isEmpty()) {
            return Optional.empty();
        }
        if (to.url() != null && body.contains(to.url().toLowerCase(Locale.ROOT))) {
            return Optional.of(new Suggestion(from.id(), to.id(), "CITES", 1.0,
                    "\"" + from.title() + "\" links to the URL of \"" + to.title() + "\""));
        }
        String title = to.title().toLowerCase(Locale.ROOT);
        if (title.length() >= MIN_TITLE_LENGTH && body.contains(title)) {
            return Optional.of(new Suggestion(from.id(), to.id(), "CITES", 1.0,
                    "\"" + from.title() + "\" mentions \"" + to.title() + "\""));
        }
        return Optional.empty();
    }
}
