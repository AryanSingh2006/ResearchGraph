package com.researchgraph.export;

import com.researchgraph.export.ExportDocument.Block;
import com.researchgraph.export.ExportDocument.Bullet;
import com.researchgraph.export.ExportDocument.Heading;
import com.researchgraph.export.ExportDocument.Paragraph;
import com.researchgraph.export.ExportDocument.Quote;
import com.researchgraph.export.ExportDocument.Small;
import com.researchgraph.export.ExportDocument.Table;
import java.util.List;
import java.util.stream.Collectors;

/** Writes an {@link ExportDocument} as GitHub-flavoured Markdown. */
public final class MarkdownRenderer {

    private MarkdownRenderer() {
    }

    public static String render(ExportDocument document) {
        StringBuilder out = new StringBuilder();
        Class<?> previous = null;
        for (Block block : document.blocks()) {
            // list items stay together; everything else is separated by a blank line
            if (previous != null && !(block instanceof Bullet && previous == Bullet.class)) {
                out.append('\n');
            }
            switch (block) {
                case Heading h -> out.append("#".repeat(h.level())).append(' ').append(inline(h.text())).append('\n');
                case Paragraph p -> out.append(inline(p.text())).append('\n');
                case Bullet b -> {
                    out.append("  ".repeat(b.depth())).append("- ").append(inline(b.text()));
                    if (b.url() != null) {
                        out.append(" <").append(b.url().replace(">", "%3E").replace(" ", "%20")).append('>');
                    }
                    out.append('\n');
                }
                case Quote q -> q.text().lines().forEach(line -> out.append("> ").append(inline(line)).append('\n'));
                case Small s -> out.append('_').append(inline(s.text())).append("_\n");
                case Table t -> table(out, t);
            }
            previous = block.getClass();
        }
        return out.toString();
    }

    private static void table(StringBuilder out, Table table) {
        out.append(row(table.headers()));
        out.append(table.headers().stream().map(h -> "---").collect(Collectors.joining(" | ", "| ", " |\n")));
        table.rows().forEach(r -> out.append(row(r)));
    }

    private static String row(List<String> cells) {
        return cells.stream().map(c -> cell(c)).collect(Collectors.joining(" | ", "| ", " |\n"));
    }

    private static String cell(String text) {
        return inline(text == null ? "" : text).replace("|", "\\|").replaceAll("\\s*\\R\\s*", " ");
    }

    /** Keeps text from being read as Markdown markup it was never meant to be. */
    static String inline(String text) {
        String escaped = text.replace("\\", "\\\\").replace("*", "\\*").replace("_", "\\_")
                .replace("`", "\\`").replace("[", "\\[").replace("]", "\\]").replace("<", "&lt;");
        // a line starting with # or a number and a dot would turn into a heading or a numbered list
        return escaped.replaceAll("(?m)^(#|\\d+\\.\\s)", "\\\\$1");
    }
}
