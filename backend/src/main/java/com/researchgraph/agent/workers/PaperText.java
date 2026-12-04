package com.researchgraph.agent.workers;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Finds the parts of a paper that are worth summarising: the abstract, and the body without the reference list.
 * Works on plain text with line breaks (PDFs, pasted text, fetched pages) and, less precisely, on text that was
 * flattened to one line.
 */
public final class PaperText {

    static final int MIN_ABSTRACT_CHARS = 150;
    static final int MAX_ABSTRACT_CHARS = 3000;
    /** The abstract is near the top; a word "Abstract" further down is something else. */
    static final int ABSTRACT_SEARCH_CHARS = 8000;

    private static final Pattern ABSTRACT_HEADING = Pattern.compile(
            "(?m)(?:^[ \\t]*|(?<=[.!?\\s]))(?:Abstract|ABSTRACT|Summary|SUMMARY)[ \\t]*[:.\\-]?[ \\t]*(?:\\R|(?=[A-Z]))");

    // headings that end the abstract
    private static final Pattern ABSTRACT_END = Pattern.compile(
            "(?m)^[ \\t]*(?:\\d+\\.?[ \\t]*)?(?:Introduction|INTRODUCTION|Keywords|KEYWORDS|Key words|Index Terms|Main|"
                    + "Background|Key points|Similar content being viewed by others|Access through your institution)"
                    + "\\b|(?<=[.!?])[ \\t]+(?:\\d+\\.?[ \\t]*)?(?:Introduction|INTRODUCTION|Keywords|Index Terms|"
                    + "Similar content being viewed by others|Access through your institution)\\b");

    // headings that start the back matter: everything after them is references, credits and notes
    private static final Pattern BACK_MATTER = Pattern.compile(
            "(?m)^[ \\t]*(?:\\d+\\.?[ \\t]*)?(?:References|REFERENCES|Bibliography|BIBLIOGRAPHY|Works [Cc]ited|"
                    + "Literature [Cc]ited|Acknowledge?ments|ACKNOWLEDGE?MENTS|Reference list)[ \\t]*:?[ \\t]*$");

    // the same headings inside flattened text, followed by what a reference list looks like
    private static final Pattern FLAT_BACK_MATTER = Pattern.compile(
            "(?<=[.!?)])[ \\t]+(?:References|Bibliography|Reference list)[ \\t]+(?:\\[?1[.\\]]|[A-Z][A-Za-z'\\-]+,[ \\t]+[A-Z]\\.)");

    private PaperText() {
    }

    /** The abstract, or null when the text does not have a clear one. */
    public static String abstractOf(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        String head = text.length() > ABSTRACT_SEARCH_CHARS ? text.substring(0, ABSTRACT_SEARCH_CHARS) : text;
        Matcher heading = ABSTRACT_HEADING.matcher(head);
        if (!heading.find()) {
            return null;
        }
        String rest = text.substring(heading.end());
        Matcher end = ABSTRACT_END.matcher(rest);
        String candidate = end.find() ? rest.substring(0, end.start()) : rest;
        candidate = upToSentence(candidate.strip(), MAX_ABSTRACT_CHARS);
        return candidate.length() >= MIN_ABSTRACT_CHARS ? candidate : null;
    }

    /** The text without references, acknowledgements and what follows them. Only cuts in the second half. */
    public static String withoutBackMatter(String text) {
        if (text == null) {
            return null;
        }
        int half = text.length() / 2;
        for (Pattern pattern : new Pattern[] {BACK_MATTER, FLAT_BACK_MATTER}) {
            Matcher m = pattern.matcher(text);
            while (m.find()) {
                if (m.start() >= half) {
                    return text.substring(0, m.start()).strip();
                }
            }
        }
        return text;
    }

    /** Cleans an abstract taken from a page (meta tag or abstract block); null when it is too short to use. */
    public static String usableAbstract(String text) {
        if (text == null) {
            return null;
        }
        String clean = text.replaceFirst("^\\s*(?:Abstract|ABSTRACT)\\s*[:.\\-]?\\s*", "").replaceAll("\\s+", " ").strip();
        return clean.length() >= MIN_ABSTRACT_CHARS ? upToSentence(clean, MAX_ABSTRACT_CHARS) : null;
    }

    private static String upToSentence(String text, int max) {
        if (text.length() <= max) {
            return text;
        }
        String cut = text.substring(0, max);
        int stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
        return stop > max / 2 ? cut.substring(0, stop + 1) : cut.strip();
    }
}
