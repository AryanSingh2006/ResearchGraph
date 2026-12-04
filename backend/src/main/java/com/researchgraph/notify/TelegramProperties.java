package com.researchgraph.notify;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** The bot runs only when a token from BotFather is set. */
@ConfigurationProperties("researchgraph.telegram")
public record TelegramProperties(String botToken, String apiUrl, Duration pollTimeout, Duration linkCodeTtl) {

    public TelegramProperties {
        apiUrl = apiUrl == null || apiUrl.isBlank() ? "https://api.telegram.org" : apiUrl;
        pollTimeout = pollTimeout == null ? Duration.ofSeconds(25) : pollTimeout;
        linkCodeTtl = linkCodeTtl == null ? Duration.ofMinutes(10) : linkCodeTtl;
    }

    public boolean enabled() {
        return botToken != null && !botToken.isBlank();
    }
}
