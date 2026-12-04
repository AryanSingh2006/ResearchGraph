package com.researchgraph.fetch;

import java.io.IOException;
import java.io.InputStream;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.stream.Collectors;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeTraversor;
import org.jsoup.select.NodeVisitor;
import org.springframework.stereotype.Component;

/**
 * Downloads a web page or PDF for the Reader and returns its plain text.
 * Nodes hold URLs typed by users, so this must not become a way into our own network (SSRF): only http(s),
 * every redirect is checked again, and the host must resolve to a public address (no localhost, private ranges,
 * link-local such as the cloud metadata address 169.254.169.254, multicast). Size and time are capped.
 * shortcut: the address is checked before connecting, not pinned for the connection itself (DNS rebinding could
 * slip through); pin the resolved address if this ever serves untrusted users at scale.
 */
@Component
public class SafeFetcher {

    static final int MAX_REDIRECTS = 3;

    /** abstractText is the abstract the page marks as such (meta tag or abstract block), or null. */
    public record Fetched(String url, String title, String text, String contentType, String abstractText) {

        public Fetched(String url, String title, String text, String contentType) {
            this(url, title, text, contentType, null);
        }
    }

    // reference lists, figure lists and "related articles" blocks that publishers mark up; noise for a summary
    private static final String NOISE = "script, style, noscript, nav, header, footer, aside, form, "
            + "[role=doc-bibliography], #references, #Bib1, #bibliography, .references, .ref-list, .reference-list, "
            + ".c-article-references, .bibliography, section[data-title=References], .c-article-recommendations, "
            + ".related-articles";

    // publishers put the abstract in one of these meta tags; the first one that is present wins
    private static final String[] ABSTRACT_META = {
        "meta[name=citation_abstract]", "meta[name=dc.description]", "meta[name=DC.description]",
        "meta[name=description]", "meta[property=og:description]"};

    private static final String ABSTRACT_BLOCK = "#Abs1-content, section[aria-labelledby=Abs1], blockquote.abstract, "
            + "section.abstract, div.abstract, #abstract, [role=doc-abstract], .c-article-section__content--abstract";

    public static class FetchException extends Exception {
        public FetchException(String message) {
            super(message);
        }
    }

    private final FetchProperties properties;
    private final HttpClient client;

    public SafeFetcher(FetchProperties properties) {
        this.properties = properties;
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(properties.timeout())
                .build();
    }

    public Fetched fetch(String url) throws FetchException {
        URI uri = parse(url);
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            checkAllowed(uri);
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(properties.timeout())
                    .header("User-Agent", "ResearchGraphReader/0.1")
                    .header("Accept", "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5")
                    .GET()
                    .build();
            HttpResponse<InputStream> response = send(request);
            int status = response.statusCode();
            if (status >= 300 && status < 400) {
                String location = response.headers().firstValue("Location")
                        .orElseThrow(() -> new FetchException("Redirect without a Location header"));
                close(response);
                uri = uri.resolve(location);
                continue;
            }
            if (status != 200) {
                close(response);
                throw new FetchException("The site answered HTTP " + status);
            }
            String contentType = response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT);
            byte[] body = readCapped(response.body());
            return extract(uri.toString(), contentType, body);
        }
        throw new FetchException("Too many redirects");
    }

    void checkAllowed(URI uri) throws FetchException {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new FetchException("Only http and https links can be read");
        }
        if (uri.getHost() == null) {
            throw new FetchException("The link has no host");
        }
        if (properties.allowPrivateHosts()) {
            return;
        }
        try {
            for (InetAddress address : InetAddress.getAllByName(uri.getHost())) {
                if (isPrivate(address)) {
                    throw new FetchException("Links to private or local addresses are not read");
                }
            }
        } catch (UnknownHostException e) {
            throw new FetchException("Unknown host " + uri.getHost());
        }
    }

    static boolean isPrivate(InetAddress address) {
        if (address.isLoopbackAddress() || address.isSiteLocalAddress() || address.isLinkLocalAddress()
                || address.isAnyLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = address.getAddress();
        if (address instanceof Inet6Address) {
            // fc00::/7 unique local addresses
            return (bytes[0] & 0xfe) == 0xfc;
        }
        // 100.64.0.0/10 carrier-grade NAT, also used inside some clouds
        return (bytes[0] & 0xff) == 100 && (bytes[1] & 0xc0) == 64;
    }

    private Fetched extract(String url, String contentType, byte[] body) throws FetchException {
        boolean pdf = contentType.contains("application/pdf")
                || (body.length > 4 && body[0] == '%' && body[1] == 'P' && body[2] == 'D' && body[3] == 'F');
        if (pdf) {
            try (PDDocument document = Loader.loadPDF(body)) {
                String title = document.getDocumentInformation().getTitle();
                return new Fetched(url, title == null || title.isBlank() ? null : title.strip(),
                        new PDFTextStripper().getText(document).strip(), "application/pdf");
            } catch (IOException e) {
                throw new FetchException("Could not read the PDF: " + e.getMessage());
            }
        }
        String text = new String(body, charset(contentType));
        if (contentType.contains("html") || contentType.isEmpty() || text.stripLeading().startsWith("<")) {
            Document page = Jsoup.parse(text, url);
            String abstractText = abstractOf(page);
            page.select(NOISE).remove();
            Element main = page.selectFirst("article");
            if (main == null) {
                main = page.selectFirst("main");
            }
            if (main == null) {
                main = page.body();
            }
            return new Fetched(url, page.title().isBlank() ? null : page.title().strip(),
                    main == null ? "" : blockText(main), "text/html", abstractText);
        }
        if (contentType.startsWith("text/")) {
            return new Fetched(url, null, text.strip(), contentType);
        }
        throw new FetchException("Cannot read content of type " + contentType);
    }

    /** The longest abstract the page offers: a meta tag or an element marked as the abstract. */
    static String abstractOf(Document page) {
        String best = null;
        for (String selector : ABSTRACT_META) {
            Element meta = page.selectFirst(selector);
            if (meta != null && !meta.attr("content").isBlank()) {
                best = longer(best, meta.attr("content"));
                if (selector.contains("citation_abstract")) {
                    break;
                }
            }
        }
        Element block = page.selectFirst(ABSTRACT_BLOCK);
        if (block != null) {
            best = longer(best, block.text());
        }
        // og and description tags are often one-line teasers; the Reader decides whether it is long enough
        return best == null ? null : best.replaceAll("\\s+", " ").strip();
    }

    private static String longer(String a, String b) {
        return a == null || b.strip().length() > a.length() ? b.strip() : a;
    }

    /** Text with one line per paragraph, heading or list item, so later steps can still find the headings. */
    static String blockText(Element root) {
        StringBuilder out = new StringBuilder();
        NodeTraversor.traverse(new NodeVisitor() {
            @Override
            public void head(org.jsoup.nodes.Node node, int depth) {
                if (node instanceof TextNode textNode) {
                    out.append(textNode.text());
                } else if (node instanceof Element element && (element.isBlock() || element.normalName().equals("br"))) {
                    out.append('\n');
                }
            }

            @Override
            public void tail(org.jsoup.nodes.Node node, int depth) {
                // jsoup counts <br> as a block too; it is one line break, which head() already added
                if (node instanceof Element element && element.isBlock() && !element.normalName().equals("br")) {
                    out.append('\n');
                }
            }
        }, root);
        String text = out.toString().lines()
                .map(line -> line.replaceAll("[ \\t\\u00a0]+", " ").strip())
                .collect(Collectors.joining("\n"));
        // one empty line at most between blocks
        return text.replaceAll("\\n{3,}", "\n\n").strip();
    }

    private byte[] readCapped(InputStream in) throws FetchException {
        try (in) {
            byte[] body = in.readNBytes((int) properties.maxBytes() + 1);
            if (body.length > properties.maxBytes()) {
                throw new FetchException("The page is larger than " + properties.maxBytes() / (1024 * 1024) + " MB");
            }
            return body;
        } catch (IOException e) {
            throw new FetchException("Download failed: " + e.getMessage());
        }
    }

    private HttpResponse<InputStream> send(HttpRequest request) throws FetchException {
        try {
            return client.send(request, HttpResponse.BodyHandlers.ofInputStream());
        } catch (IOException e) {
            throw new FetchException("Download failed: " + e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new FetchException("Download interrupted");
        }
    }

    private static URI parse(String url) throws FetchException {
        try {
            return URI.create(url.strip());
        } catch (IllegalArgumentException e) {
            throw new FetchException("Not a valid link");
        }
    }

    private static Charset charset(String contentType) {
        int at = contentType.indexOf("charset=");
        if (at >= 0) {
            try {
                return Charset.forName(contentType.substring(at + 8).split(";")[0].strip().replace("\"", ""));
            } catch (RuntimeException ignored) {
                // unknown charset name: fall back to UTF-8
            }
        }
        return StandardCharsets.UTF_8;
    }

    private static void close(HttpResponse<InputStream> response) {
        try {
            response.body().close();
        } catch (IOException ignored) {
            // nothing to do: we are discarding this response anyway
        }
    }
}
