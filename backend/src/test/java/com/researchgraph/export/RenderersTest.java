package com.researchgraph.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class RenderersTest {

    @Test
    void markdownEscapesMarkup() {
        String md = MarkdownRenderer.render(new ExportDocument()
                .heading(2, "Results *bold*")
                .paragraph("# not a heading")
                .bullet(0, "one")
                .bullet(1, "two [x]")
                .table(List.of("A", "B"), List.of(List.of("a|b", "c"))));

        assertThat(md).isEqualTo("""
                ## Results \\*bold\\*

                \\# not a heading

                - one
                  - two \\[x\\]

                | A | B |
                | --- | --- |
                | a\\|b | c |
                """);
    }

    @Test
    void longPdfGetsMorePagesAndUnknownCharactersBecomeQuestionMarks() throws Exception {
        ExportDocument doc = new ExportDocument().heading(1, "Long one");
        for (int i = 0; i < 200; i++) {
            doc.bullet(0, "Line number " + i + " with a reasonably long sentence so that it wraps around once or twice "
                    + "on an A4 page with normal margins");
        }
        doc.paragraph("Greek αβ and a very long word " + "x".repeat(400));

        try (PDDocument pdf = Loader.loadPDF(PdfRenderer.render(doc))) {
            assertThat(pdf.getNumberOfPages()).isGreaterThan(3);
            String text = new PDFTextStripper().getText(pdf);
            assertThat(text).contains("Greek ?? and", "Line number 199", "Page 1 of " + pdf.getNumberOfPages());
        }
    }

    @Test
    void fileNamesAreSlugs() {
        assertThat(ExportService.fileName("Dropout study: v2!")).isEqualTo("dropout-study-v2");
        assertThat(ExportService.fileName("???")).isEqualTo("workspace");
        assertThat(ExportService.label("NOT_REPRODUCED")).isEqualTo("Not reproduced");
    }
}
