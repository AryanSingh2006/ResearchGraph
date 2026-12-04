package com.researchgraph.agent.workers;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PaperTextTest {

    private static final String ABSTRACT = "Graphs are flexible mathematical objects that can represent many entities "
            + "and knowledge from different domains. Graph neural networks are models that learn functions over graphs.";

    @Test
    void findsAnAbstractUnderItsOwnHeading() {
        String text = "TL;DR\nA short teaser.\n\nAbstract\n" + ABSTRACT + "\n\n1 Introduction\nGraphs are everywhere.";

        assertThat(PaperText.abstractOf(text)).isEqualTo(ABSTRACT);
    }

    @Test
    void findsAnAbstractInFlattenedPageText() {
        String text = "Nature Reviews Primer Published: 2024 Abstract " + ABSTRACT
                + " Similar content being viewed by others Some other paper.";

        assertThat(PaperText.abstractOf(text)).isEqualTo(ABSTRACT);
    }

    @Test
    void noAbstractWhenThereIsNoHeadingOrItIsTooShort() {
        assertThat(PaperText.abstractOf("Dropout drops units at random. It reduces overfitting.")).isNull();
        assertThat(PaperText.abstractOf("Abstract\nToo short.\n\nIntroduction\nText.")).isNull();
        assertThat(PaperText.abstractOf("Abstract art is a style. " + ABSTRACT)).isNull();
        assertThat(PaperText.abstractOf(null)).isNull();
    }

    @Test
    void aLongAbstractIsCutAtASentence() {
        String text = "Abstract\n" + "This sentence is part of a very long abstract. ".repeat(100);

        String found = PaperText.abstractOf(text);
        assertThat(found).hasSizeLessThanOrEqualTo(PaperText.MAX_ABSTRACT_CHARS).endsWith(".");
    }

    @Test
    void cutsTheReferenceListAndWhatFollows() {
        String body = "Dropout drops units at random during training.\n".repeat(50);
        String text = body + "\nReferences\n1. Xu, K. How powerful are graph neural networks? 2019.\n"
                + "\nAcknowledgements\nWe thank everyone.";

        assertThat(PaperText.withoutBackMatter(text)).isEqualTo(body.strip());
    }

    @Test
    void cutsReferencesInFlattenedTextToo() {
        String body = "Dropout drops units at random during training. ".repeat(50);
        String text = body + "References 1. Xu, K. How powerful are graph neural networks? 2019.";

        assertThat(PaperText.withoutBackMatter(text)).isEqualTo(body.strip());
    }

    @Test
    void keepsAReferencesHeadingInTheFirstHalf() {
        String text = "References\nA short list of sources is below.\n" + "Main text continues here. ".repeat(40);

        assertThat(PaperText.withoutBackMatter(text)).isEqualTo(text);
    }

    @Test
    void pageAbstractsAreCleanedAndTeasersRefused() {
        assertThat(PaperText.usableAbstract("Abstract: " + ABSTRACT)).isEqualTo(ABSTRACT);
        assertThat(PaperText.usableAbstract("A short teaser line.")).isNull();
        assertThat(PaperText.usableAbstract(null)).isNull();
    }
}
