package com.researchgraph.notify;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Runs code as a user, the same way a request with their access token would. The services keep their
 * {@code @PreAuthorize} checks, so a viewer who taps Approve in Telegram is refused just like in the web app.
 */
final class ActingUser {

    private ActingUser() {
    }

    static <T> T run(UUID userId, Supplier<T> work) {
        SecurityContext previous = SecurityContextHolder.getContext();
        Instant now = Instant.now();
        Jwt jwt = Jwt.withTokenValue("telegram").header("alg", "none").subject(userId.toString())
                .issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(new JwtAuthenticationToken(jwt, List.of()));
        SecurityContextHolder.setContext(context);
        try {
            return work.get();
        } finally {
            SecurityContextHolder.setContext(previous);
        }
    }
}
