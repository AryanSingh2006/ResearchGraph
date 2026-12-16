package com.researchgraph.common;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Startup fails with a clear message when JWT_SECRET is missing or too short. */
@Validated
@ConfigurationProperties("researchgraph.jwt")
public record JwtProperties(
        @NotNull
        @Size(min = 32, message = "JWT_SECRET must be set in .env and be at least 32 characters")
        String secret,
        @NotNull
        Duration accessTtl,
        @NotNull
        Duration refreshTtl) {

    public SecretKey key() {
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }
}
