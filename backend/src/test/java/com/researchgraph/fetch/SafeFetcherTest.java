package com.researchgraph.fetch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.fetch.SafeFetcher.FetchException;
import com.researchgraph.fetch.SafeFetcher.Fetched;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Uses the JDK's built-in HTTP server on localhost as the "internet". */
class SafeFetcherTest {

    private HttpServer server;
    private String base;

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/page", exchange -> respond(exchange, 200, "text/html; charset=utf-8", """
                <html><head><title>Dropout explained</title><script>steal()</script></head>
                <body><nav>Home | About</nav><article><h1>Dropout</h1><p>Dropout drops units while training.</p></article>
                <footer>Copyright</footer></body></html>""".getBytes(StandardCharsets.UTF_8)));
        server.createContext("/redirect", exchange -> {
            exchange.getResponseHeaders().add("Location", "/page");
            respond(exchange, 302, "text/plain", new byte[0]);
        });
        server.createContext("/to-file", exchange -> {
            exchange.getResponseHeaders().add("Location", "file:///etc/passwd");
            respond(exchange, 302, "text/plain", new byte[0]);
        });
        server.createContext("/paper.pdf", exchange -> respond(exchange, 200, "application/pdf", pdf("Dropout paper text")));
        server.createContext("/big", exchange -> respond(exchange, 200, "text/plain", new byte[5000]));
        server.createContext("/missing", exchange -> respond(exchange, 404, "text/plain", new byte[0]));
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    @Test
    void blocksLocalAndPrivateAddressesByDefault() {
        SafeFetcher fetcher = fetcher(false, 10_000_000);

        assertThatThrownBy(() -> fetcher.fetch(base + "/page")).isInstanceOf(FetchException.class)
                .hasMessageContaining("private or local");
        assertThatThrownBy(() -> fetcher.fetch("http://169.254.169.254/latest/meta-data/"))
                .hasMessageContaining("private or local");
        assertThatThrownBy(() -> fetcher.fetch("file:///etc/passwd")).hasMessageContaining("Only http and https");
        assertThatThrownBy(() -> fetcher.fetch("ftp://example.com/x")).hasMessageContaining("Only http and https");
    }

    @Test
    void recognisesPrivateRanges() throws Exception {
        for (String address : new String[]{"127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254",
                "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1"}) {
            assertThat(SafeFetcher.isPrivate(InetAddress.getByName(address))).as(address).isTrue();
        }
        for (String address : new String[]{"8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"}) {
            assertThat(SafeFetcher.isPrivate(InetAddress.getByName(address))).as(address).isFalse();
        }
    }

    @Test
    void readsTheMainTextOfAPage() throws Exception {
        Fetched page = fetcher(true, 10_000_000).fetch(base + "/page");

        assertThat(page.title()).isEqualTo("Dropout explained");
        assertThat(page.text()).contains("Dropout drops units while training.")
                .doesNotContain("steal").doesNotContain("Home | About").doesNotContain("Copyright");
        assertThat(page.contentType()).isEqualTo("text/html");
    }

    @Test
    void keepsParagraphsApartAndDropsReferenceLists() {
        org.jsoup.nodes.Document page = org.jsoup.Jsoup.parse("""
                <html><head>
                <meta name="description" content="Short teaser.">
                <meta name="citation_abstract" content="The abstract   of the paper.">
                </head><body><article><h1>Title</h1><p>First <em>paragraph</em> here.</p><ul><li>One</li><li>Two</li></ul>
                <p>Line<br>break</p><section id="Abs1-content">Abstract block text that is longer than the meta tag.</section>
                </article></body></html>""");

        assertThat(SafeFetcher.blockText(page.body())).isEqualTo("""
                Title

                First paragraph here.

                One

                Two

                Line
                break

                Abstract block text that is longer than the meta tag.""");
        // citation_abstract wins over the description tags, the longer abstract block wins over both
        assertThat(SafeFetcher.abstractOf(page)).isEqualTo("Abstract block text that is longer than the meta tag.");
    }

    @Test
    void referenceSectionsAreLeftOutOfThePageText() throws Exception {
        server.createContext("/with-refs", exchange -> respond(exchange, 200, "text/html", """
                <html><body><article><p>Main text.</p><section role="doc-bibliography"><h2>References</h2>
                <p>Xu, K. How powerful are graph neural networks?</p></section></article></body></html>"""
                .getBytes(StandardCharsets.UTF_8)));

        Fetched page = fetcher(true, 10_000_000).fetch(base + "/with-refs");

        assertThat(page.text()).isEqualTo("Main text.");
        assertThat(page.abstractText()).isNull();
    }

    @Test
    void followsRedirectsButChecksEachOne() throws Exception {
        assertThat(fetcher(true, 10_000_000).fetch(base + "/redirect").text()).contains("Dropout drops units");
        assertThatThrownBy(() -> fetcher(true, 10_000_000).fetch(base + "/to-file"))
                .hasMessageContaining("Only http and https");
    }

    @Test
    void readsPdfText() throws Exception {
        Fetched paper = fetcher(true, 10_000_000).fetch(base + "/paper.pdf");

        assertThat(paper.contentType()).isEqualTo("application/pdf");
        assertThat(paper.text()).contains("Dropout paper text");
    }

    @Test
    void refusesTooLargeAndMissingPages() {
        assertThatThrownBy(() -> fetcher(true, 2000).fetch(base + "/big")).hasMessageContaining("larger than");
        assertThatThrownBy(() -> fetcher(true, 10_000_000).fetch(base + "/missing")).hasMessageContaining("HTTP 404");
    }

    private static SafeFetcher fetcher(boolean allowPrivate, long maxBytes) {
        return new SafeFetcher(new FetchProperties(allowPrivate, Duration.ofSeconds(5), maxBytes));
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, int status, String type, byte[] body)
            throws IOException {
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
        }
    }

    static byte[] pdf(String text) throws IOException {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(72, 700);
                content.showText(text);
                content.endText();
            }
            document.save(out);
            return out.toByteArray();
        }
    }
}
