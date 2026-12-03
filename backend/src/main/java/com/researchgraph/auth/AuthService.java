package com.researchgraph.auth;

import com.researchgraph.auth.AuthDtos.LoginRequest;
import com.researchgraph.auth.AuthDtos.RegisterRequest;
import com.researchgraph.auth.AuthDtos.TokenResponse;
import com.researchgraph.auth.AuthDtos.UserResponse;
import com.researchgraph.common.ApiException;

import java.time.Instant;

import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {

    static final String BAD_LOGIN = "Wrong email or password";
    static final String BAD_REFRESH = "Refresh token is invalid or expired";
    static final String DISPLAY_NAME_TAKEN = "This display name is already taken";

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;

    @Transactional
    public TokenResponse register(RegisterRequest request) {
        String email = request.email().trim();
        String displayName = request.displayName().trim();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("This email is already registered");
        }
        if (userRepository.existsByDisplayNameIgnoreCase(displayName)) {
            throw ApiException.conflict(DISPLAY_NAME_TAKEN);
        }
        String passwordHash = passwordEncoder.encode(request.password());
        User user = new User(email, passwordHash, displayName);
        return tokenService.issue(userRepository.save(user));
    }

    @Transactional
    public TokenResponse login(LoginRequest request) {
        // same message for unknown email and wrong password, so emails cannot be probed
        User user = userRepository.findByEmailIgnoreCase(request.email().trim())
                .filter(found -> passwordEncoder.matches(request.password(), found.getPasswordHash()))
                .orElseThrow(() -> ApiException.unauthorized(BAD_LOGIN));
        return tokenService.issue(user);
    }

    /**
     * Rotation: the presented token is revoked and a new pair is issued.
     */
    @Transactional
    public TokenResponse refresh(String refreshToken) {
        Instant now = Instant.now();
        RefreshToken stored = refreshTokenRepository.findByTokenHash(TokenService.hash(refreshToken))
                .filter(token -> token.isUsable(now))
                .orElseThrow(() -> ApiException.unauthorized(BAD_REFRESH));
        stored.setRevokedAt(now);
        User user = userRepository.findById(stored.getUserId())
                .orElseThrow(() -> ApiException.unauthorized(BAD_REFRESH));
        return tokenService.issue(user);
    }

    @Transactional(readOnly = true)
    public UserResponse me() {
        return userRepository.findById(CurrentUser.id())
                .map(UserResponse::from)
                .orElseThrow(() -> ApiException.notFound("User no longer exists"));
    }
}
