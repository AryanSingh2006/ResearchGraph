package com.researchgraph.export;

import com.researchgraph.export.ExportDocument.Block;
import com.researchgraph.export.ExportDocument.Bullet;
import com.researchgraph.export.ExportDocument.Heading;
import com.researchgraph.export.ExportDocument.Paragraph;
import com.researchgraph.export.ExportDocument.Quote;
import com.researchgraph.export.ExportDocument.Small;
import com.researchgraph.export.ExportDocument.Table;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDPageContentStream.AppendMode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts.FontName;

/**
 * Writes an {@link ExportDocument} as an A4 PDF with PDFBox: word wrap, page breaks and page numbers. It uses the
 * built-in Helvetica fonts, so nothing has to be bundled; a character those fonts cannot draw is written as "?".
 */
public final class PdfRenderer {

    private static final float MARGIN = 54;
    private static final PDRectangle PAGE = PDRectangle.A4;
    private static final float WIDTH = PAGE.getWidth() - 2 * MARGIN;
    private static final Color TEXT = new Color(0x1F, 0x29, 0x33);
    private static final Color MUTED = new Color(0x6B, 0x72, 0x80);
    private static final Color RULE = new Color(0xD1, 0xD5, 0xDB);

    private final PDDocument pdf = new PDDocument();
    private final PDFont regular = new PDType1Font(FontName.HELVETICA);
    private final PDFont bold = new PDType1Font(FontName.HELVETICA_BOLD);
    private final PDFont italic = new PDType1Font(FontName.HELVETICA_OBLIQUE);
    private final Map<PDFont, Map<Character, Boolean>> drawable = new HashMap<>();
    private PDPageContentStream out;
    private float y;

    private PdfRenderer() {
    }

    public static byte[] render(ExportDocument document) {
        PdfRenderer renderer = new PdfRenderer();
        try {
            return renderer.write(document);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private byte[] write(ExportDocument document) throws IOException {
        try (pdf) {
            PDDocumentInformation info = pdf.getDocumentInformation();
            info.setTitle(document.title());
            info.setCreator("ResearchGraph");
            newPage();
            for (Block block : document.blocks()) {
                switch (block) {
                    case Heading h -> heading(h);
                    case Paragraph p -> text(p.text(), regular, 10, 0, TEXT, 4);
                    case Bullet b -> bullet(b);
                    case Quote q -> quote(q.text());
                    case Small s -> text(s.text(), italic, 9, 0, MUTED, 6);
                    case Table t -> table(t);
                }
            }
            out.close();
            pageNumbers();
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            pdf.save(bytes);
            return bytes.toByteArray();
        }
    }

    private void heading(Heading h) throws IOException {
        float size = switch (h.level()) {
            case 1 -> 20;
            case 2 -> 15;
            case 3 -> 12;
            default -> 10.5f;
        };
        float before = switch (h.level()) {
            case 1 -> 0;
            case 2 -> 16;
            case 3 -> 10;
            default -> 6;
        };
        // a heading never sits alone at the bottom of a page
        if (y - before - size * 3.5f < MARGIN) {
            newPage();
        } else {
            y -= before;
        }
        text(h.text(), bold, size, 0, TEXT, h.level() == 2 ? 2 : 3);
        if (h.level() <= 2) {
            line(MARGIN, y + 1, MARGIN + WIDTH, y + 1, RULE);
            y -= 6;
        }
    }

    private void bullet(Bullet b) throws IOException {
        float indent = 10 + b.depth() * 14;
        String marker = b.depth() == 0 ? "-" : "·";
        List<String> lines = wrap(b.url() == null ? b.text() : b.text() + " " + b.url(), regular, 10, WIDTH - indent);
        float leading = 10 * 1.35f;
        for (int i = 0; i < lines.size(); i++) {
            room(leading);
            if (i == 0) {
                write(marker, regular, 10, MARGIN + indent - 9, y - 10, MUTED);
            }
            write(lines.get(i), regular, 10, MARGIN + indent, y - 10, TEXT);
            y -= leading;
        }
        y -= 1.5f;
    }

    private void quote(String text) throws IOException {
        List<String> lines = wrap(text, italic, 9.5f, WIDTH - 24);
        float leading = 9.5f * 1.35f;
        for (String l : lines) {
            room(leading);
            line(MARGIN + 10, y, MARGIN + 10, y - leading, RULE);
            write(l, italic, 9.5f, MARGIN + 18, y - 9.5f, MUTED);
            y -= leading;
        }
        y -= 4;
    }

    private void table(Table table) throws IOException {
        int columns = table.headers().size();
        float column = WIDTH / columns;
        List<List<String>> rows = new ArrayList<>();
        rows.add(table.headers());
        rows.addAll(table.rows());
        y -= 2;
        for (int r = 0; r < rows.size(); r++) {
            PDFont font = r == 0 ? bold : regular;
            List<List<String>> cells = new ArrayList<>();
            int height = 1;
            for (int c = 0; c < columns; c++) {
                String value = c < rows.get(r).size() ? rows.get(r).get(c) : "";
                List<String> lines = wrap(value == null ? "" : value, font, 9, column - 6);
                cells.add(lines);
                height = Math.max(height, lines.size());
            }
            float leading = 9 * 1.35f;
            room(height * leading + 4);
            for (int c = 0; c < columns; c++) {
                float lineY = y - 9;
                for (String l : cells.get(c)) {
                    write(l, font, 9, MARGIN + c * column, lineY, TEXT);
                    lineY -= leading;
                }
            }
            y -= height * leading + 2;
            line(MARGIN, y, MARGIN + WIDTH, y, RULE);
            y -= 2;
        }
        y -= 6;
    }

    private void text(String text, PDFont font, float size, float indent, Color color, float after) throws IOException {
        float leading = size * 1.35f;
        for (String paragraph : text.split("\\R", -1)) {
            for (String l : wrap(paragraph, font, size, WIDTH - indent)) {
                room(leading);
                write(l, font, size, MARGIN + indent, y - size, color);
                y -= leading;
            }
        }
        y -= after;
    }

    /** Splits text into lines that fit the width; a word longer than a whole line is cut. */
    List<String> wrap(String text, PDFont font, float size, float width) throws IOException {
        List<String> lines = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String word : clean(text, font).split(" +")) {
            if (word.isEmpty()) {
                continue;
            }
            String candidate = current.isEmpty() ? word : current + " " + word;
            if (width(candidate, font, size) <= width) {
                current = new StringBuilder(candidate);
                continue;
            }
            if (!current.isEmpty()) {
                lines.add(current.toString());
                current = new StringBuilder();
            }
            while (width(word, font, size) > width) {
                int cut = word.length() - 1;
                while (cut > 1 && width(word.substring(0, cut), font, size) > width) {
                    cut--;
                }
                lines.add(word.substring(0, cut));
                word = word.substring(cut);
            }
            current.append(word);
        }
        if (!current.isEmpty() || lines.isEmpty()) {
            lines.add(current.toString());
        }
        return lines;
    }

    /** Replaces tabs and control characters, and every character the font has no glyph for. */
    String clean(String text, PDFont font) {
        Map<Character, Boolean> known = drawable.computeIfAbsent(font, f -> new HashMap<>());
        StringBuilder sb = new StringBuilder(text.length());
        for (char ch : text.toCharArray()) {
            if (ch == '\t' || ch == '\n' || ch == '\r') {
                sb.append(' ');
            } else if (ch < 0x20) {
                continue;
            } else if (known.computeIfAbsent(ch, c -> canDraw(font, c))) {
                sb.append(ch);
            } else {
                sb.append('?');
            }
        }
        return sb.toString();
    }

    private static boolean canDraw(PDFont font, char ch) {
        try {
            font.encode(String.valueOf(ch));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
    }

    private static float width(String text, PDFont font, float size) throws IOException {
        return font.getStringWidth(text) / 1000 * size;
    }

    private void write(String text, PDFont font, float size, float x, float baseline, Color color) throws IOException {
        if (text.isEmpty()) {
            return;
        }
        out.beginText();
        out.setFont(font, size);
        out.setNonStrokingColor(color);
        out.newLineAtOffset(x, baseline);
        out.showText(text);
        out.endText();
    }

    private void line(float x1, float y1, float x2, float y2, Color color) throws IOException {
        out.setStrokingColor(color);
        out.setLineWidth(0.6f);
        out.moveTo(x1, y1);
        out.lineTo(x2, y2);
        out.stroke();
    }

    private void room(float needed) throws IOException {
        if (y - needed < MARGIN) {
            newPage();
        }
    }

    private void newPage() throws IOException {
        if (out != null) {
            out.close();
        }
        PDPage page = new PDPage(PAGE);
        pdf.addPage(page);
        out = new PDPageContentStream(pdf, page);
        y = PAGE.getHeight() - MARGIN;
    }

    private void pageNumbers() throws IOException {
        int total = pdf.getNumberOfPages();
        for (int i = 0; i < total; i++) {
            try (PDPageContentStream footer = new PDPageContentStream(pdf, pdf.getPage(i), AppendMode.APPEND, true, true)) {
                String label = "Page " + (i + 1) + " of " + total;
                footer.beginText();
                footer.setFont(regular, 8);
                footer.setNonStrokingColor(MUTED);
                footer.newLineAtOffset(PAGE.getWidth() - MARGIN - width(label, regular, 8), MARGIN / 2);
                footer.showText(label);
                footer.endText();
            }
        }
    }
}
