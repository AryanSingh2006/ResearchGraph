package com.researchgraph.export;

import java.util.ArrayList;
import java.util.List;

/**
 * A plain document built once from the workspace and written out as Markdown or PDF, so both formats always say
 * the same thing.
 */
public final class ExportDocument {

    public sealed interface Block permits Heading, Paragraph, Bullet, Quote, Table, Small {
    }

    /** Level 1 is the title, 2 a section, 3 a node or experiment, 4 a small sub-heading. */
    public record Heading(int level, String text) implements Block {
    }

    public record Paragraph(String text) implements Block {
    }

    /** A list item; depth 0 is the outer list. A url, if set, follows the text and is written as a link. */
    public record Bullet(int depth, String text, String url) implements Block {
    }

    /** Quoted source text, such as a highlight. */
    public record Quote(String text) implements Block {
    }

    public record Table(List<String> headers, List<List<String>> rows) implements Block {
    }

    /** Grey secondary text, such as the export date. */
    public record Small(String text) implements Block {
    }

    private final List<Block> blocks = new ArrayList<>();

    public ExportDocument heading(int level, String text) {
        blocks.add(new Heading(level, text));
        return this;
    }

    public ExportDocument paragraph(String text) {
        if (text != null && !text.isBlank()) {
            blocks.add(new Paragraph(text.strip()));
        }
        return this;
    }

    public ExportDocument bullet(int depth, String text) {
        blocks.add(new Bullet(depth, text, null));
        return this;
    }

    public ExportDocument link(int depth, String label, String url) {
        blocks.add(new Bullet(depth, label, url));
        return this;
    }

    public ExportDocument quote(String text) {
        if (text != null && !text.isBlank()) {
            blocks.add(new Quote(text.strip()));
        }
        return this;
    }

    public ExportDocument table(List<String> headers, List<List<String>> rows) {
        if (!rows.isEmpty()) {
            blocks.add(new Table(headers, rows));
        }
        return this;
    }

    public ExportDocument small(String text) {
        blocks.add(new Small(text));
        return this;
    }

    public List<Block> blocks() {
        return List.copyOf(blocks);
    }

    public String title() {
        return blocks.stream().filter(b -> b instanceof Heading h && h.level() == 1)
                .map(b -> ((Heading) b).text()).findFirst().orElse("Export");
    }
}
