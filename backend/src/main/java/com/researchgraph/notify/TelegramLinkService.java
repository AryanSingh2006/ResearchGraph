package com.researchgraph.notify;

import com.researchgraph.common.ApiException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Links a Telegram chat to a user. The web app asks for a one-time code, the user opens t.me/bot?start=code and
 * Telegram sends "/start code" from their chat. Codes live in memory only; a restart just means asking for a new one.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TelegramLinkService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final ObjectProvider<TelegramApi> api;
    private final TelegramProperties properties;
    private final TelegramLinkRepository linkRepository;
    private final Map<String, Pending> codes = new ConcurrentHashMap<>();

    private record Pending(UUID userId, Instant expiresAt) {
    }

    public record TelegramStatus(boolean enabled, String botUsername, boolean linked, Instant linkedAt) {
    }

    public record LinkCode(String code, String url, Instant expiresAt) {
    }

    @Transactional(readOnly = true)
    public TelegramStatus status(UUID userId) {
        Optional<TelegramLink> link = linkRepository.findById(userId);
        TelegramApi bot = api.getIfAvailable();
        return new TelegramStatus(bot != null, bot == null ? null : botName(bot), link.isPresent(),
                link.map(TelegramLink::getLinkedAt).orElse(null));
    }

    public LinkCode createCode(UUID userId) {
        TelegramApi bot = api.getIfAvailable();
        if (bot == null) {
            throw ApiException.badRequest("Telegram is not set up on this server (TELEGRAM_BOT_TOKEN is empty)");
        }
        String name = botName(bot);
        if (name == null) {
            throw ApiException.badRequest("Telegram cannot be reached right now, try again in a minute");
        }
        Instant now = Instant.now();
        codes.values().removeIf(p -> p.expiresAt().isBefore(now));
        // a user has one open code at a time
        codes.values().removeIf(p -> p.userId().equals(userId));
        byte[] bytes = new byte[12];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = now.plus(properties.linkCodeTtl());
        codes.put(code, new Pending(userId, expiresAt));
        return new LinkCode(code, "https://t.me/" + name + "?start=" + code, expiresAt);
    }

    /** Uses the code up; the chat replaces any chat the user had linked before. */
    @Transactional
    public Optional<UUID> link(String code, long chatId) {
        Pending pending = codes.remove(code);
        if (pending == null || pending.expiresAt().isBefore(Instant.now())) {
            return Optional.empty();
        }
        linkRepository.deleteByChatId(chatId);
        linkRepository.findById(pending.userId()).ifPresent(linkRepository::delete);
        linkRepository.flush();
        linkRepository.save(new TelegramLink(pending.userId(), chatId));
        return Optional.of(pending.userId());
    }

    @Transactional(readOnly = true)
    public Optional<UUID> userOf(long chatId) {
        return linkRepository.findByChatId(chatId).map(TelegramLink::getUserId);
    }

    @Transactional
    public void unlink(UUID userId) {
        linkRepository.deleteById(userId);
    }

    @Transactional
    public void unlinkChat(long chatId) {
        linkRepository.deleteByChatId(chatId);
    }

    private static String botName(TelegramApi bot) {
        try {
            return bot.username();
        } catch (RuntimeException e) {
            log.warn("Telegram getMe failed: {}", e.getClass().getSimpleName());
            return null;
        }
    }
}
