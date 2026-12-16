package com.researchgraph.auth;

import com.researchgraph.auth.AuthDtos.TokenResponse;
import com.researchgraph.auth.AuthDtos.UserResponse;
import com.researchgraph.common.JwtProperties;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

/**
 * Issues a short-lived access JWT plus a long-lived, single-use refresh token.
 */
@Service
@RequiredArgsConstructor
public class TokenService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final JwtEncoder jwtEncoder;
    private final JwtProperties properties;
    private final RefreshTokenRepository refreshTokenRepository;

    public TokenResponse issue(User user) {
        Instant now = Instant.now();

        //Creates the JWT claims(payload data) that will be included in the access token
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("researchgraph")
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .issuedAt(now)
                .expiresAt(now.plus(properties.accessTtl()))
                .build();
        //Generates and signs the JWT access token using the configured encoder and claims
        String accessToken = jwtEncoder
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();

        //Create a 32 byte container
        byte[] bytes = new byte[32];

        //Fill the array with the array with the secure random value
        RANDOM.nextBytes(bytes);

        //convert those random bytes into a URL-safe string without padding so it's clean and safe to send
        String refreshToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        //Creating refresh token object and saving it to the db
        RefreshToken stored = new RefreshToken();
        stored.setUserId(user.getId());
        stored.setTokenHash(hash(refreshToken));
        stored.setExpiresAt(now.plus(properties.refreshTtl()));
        refreshTokenRepository.save(stored);

        return new TokenResponse(accessToken, refreshToken, properties.accessTtl().toSeconds(), UserResponse.from(user));
    }

    public static String hash(String token) {
        try {
            //Select the hashing algo
            MessageDigest messageDigest = MessageDigest.getInstance("SHA-256");

            //Convert the string token into the bytes
            byte[] tokenBytes = token.getBytes(StandardCharsets.UTF_8);

            //Generate the hash of the byte tokens using the SHA_256 algo
            byte[] digest = messageDigest.digest(tokenBytes);

            //Convert the byte array into the hexadecimal String (so it is easier to store and compare in the db table)
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available in the JDK", e);
        }
    }
}
