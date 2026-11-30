package com.researchgraph.agent.workers;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class LinkerStrategyTest {

    private final NodeText dropout = node("Dropout: A Simple Way to Prevent Neural Networks from Overfitting",
            "https://jmlr.org/papers/v15/srivastava14a.html",
            "Dropout randomly drops units of a neural network during training to prevent overfitting.");
    private final NodeText blog = node("Understanding dropout regularisation",
            "https://example.com/dropout-blog",
            "A blog post: dropout drops neural network units while training, which reduces overfitting.");
    private final NodeText citing = node("My reading notes", null,
            "Notes on Dropout: A Simple Way to Prevent Neural Networks from Overfitting, section 6.");
    private final NodeText moons = node("Two moons dataset", null, "Toy 2D data shaped like two interleaving half circles.");

    @Test
    void tokensDropStopWordsAndPlurals() {
        assertThat(TextFeatures.tokens("The networks and the Units, for training!"))
                .containsExactly("network", "unit", "training");
    }

    @Test
    void embeddingLinkerFindsSimilarWordingAndIgnoresUnrelated() {
        var compare = EmbeddingSimilarity.comparer(List.of(dropout, blog, moons));

        Optional<Suggestion> related = compare.apply(dropout, blog);
        assertThat(related).isPresent();
        assertThat(related.get().reason()).startsWith("Similar wording").contains("dropout");
        assertThat(compare.apply(dropout, moons)).isEmpty();
    }

    @Test
    void sameTextGivesSimilarityOne() {
        float[] a = EmbeddingSimilarity.vector("dropout neural network training");
        assertThat(EmbeddingSimilarity.cosine(a, a)).isCloseTo(1.0, org.assertj.core.api.Assertions.within(1e-5));
    }

    @Test
    void keywordLinkerPrefersCitations() {
        Suggestion citation = KeywordSimilarity.compare(citing, dropout).orElseThrow();
        assertThat(citation.type()).isEqualTo("CITES");
        assertThat(citation.score()).isEqualTo(1.0);
        assertThat(citation.sourceId()).isEqualTo(citing.id());
        assertThat(citation.targetId()).isEqualTo(dropout.id());

        NodeText linksByUrl = node("Lab wiki", null, "See https://example.com/dropout-blog for an intro");
        assertThat(KeywordSimilarity.compare(blog, linksByUrl).orElseThrow().type()).isEqualTo("CITES");
    }

    @Test
    void keywordLinkerNeedsEnoughSharedKeywords() {
        Suggestion shared = KeywordSimilarity.compare(dropout, blog).orElseThrow();
        assertThat(shared.type()).isEqualTo("RELATED");
        assertThat(shared.reason()).startsWith("Shares keywords");
        assertThat(KeywordSimilarity.compare(dropout, moons)).isEmpty();
    }

    @Test
    void choiceSkipsExistingPairsRespectsScopeAndCap() {
        List<NodeText> nodes = List.of(dropout, blog, citing, moons);
        Set<String> existing = Set.of(LinkCandidates.pairKey(blog.id(), dropout.id()));

        List<Suggestion> all = LinkCandidates.choose(nodes, Set.of(), existing, KeywordSimilarity::compare, 5);
        assertThat(all).noneMatch(s -> Set.of(s.sourceId(), s.targetId()).equals(Set.of(dropout.id(), blog.id())));
        assertThat(all.get(0).type()).isEqualTo("CITES");

        List<Suggestion> scoped = LinkCandidates.choose(nodes, Set.of(moons.id()), Set.of(), KeywordSimilarity::compare, 5);
        assertThat(scoped).isEmpty();

        assertThat(LinkCandidates.choose(nodes, Set.of(), Set.of(), KeywordSimilarity::compare, 1)).hasSize(1);
    }

    @Test
    void readerTakesTheFirstSentences() {
        String text = "First sentence. Second one!  Third?\n Fourth sentence is left out.";
        assertThat(ReaderWorker.firstSentences(text)).isEqualTo("First sentence. Second one! Third?");
        assertThat(ReaderWorker.firstSentences("x".repeat(1000))).hasSize(ReaderWorker.MAX_CHARS).endsWith("...");
    }

    private static NodeText node(String title, String url, String body) {
        return new NodeText(UUID.randomUUID(), title, url, body);
    }
}
