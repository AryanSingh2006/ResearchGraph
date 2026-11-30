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
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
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

    public record Fetched(String url, String title, String text, String contentType) {
    }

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
            page.select("script, style, noscript, nav, header, footer, aside, form").remove();
            Element main = page.selectFirst("article");
            if (main == null) {
                main = page.selectFirst("main");
            }
            if (main == null) {
                main = page.body();
            }
            return new Fetched(url, page.title().isBlank() ? null : page.title().strip(),
                    main == null ? "" : main.text().strip(), "text/html");
        }
        if (contentType.startsWith("text/")) {
            return new Fetched(url, null, text.strip(), contentType);
        }
        throw new FetchException("Cannot read content of type " + contentType);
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
