package com.researchgraph.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.researchgraph.auth.AuthDtos.LoginRequest;
import com.researchgraph.auth.AuthDtos.RegisterRequest;
import com.researchgraph.auth.AuthDtos.TokenResponse;
import com.researchgraph.common.ApiException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private TokenService tokenService;

    @InjectMocks
    private AuthService authService;

    @Test
    void registerRejectsTakenEmail() {
        when(userRepository.existsByEmailIgnoreCase("ada@example.com")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(new RegisterRequest(" ada@example.com ", "password1", "Ada")))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsTakenDisplayName() {
        when(userRepository.existsByDisplayNameIgnoreCase("Ada")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(new RegisterRequest("ada@example.com", "password1", " Ada ")))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(ex.getMessage()).isEqualTo(AuthService.DISPLAY_NAME_TAKEN);
                });
        verify(userRepository, never()).save(any());
    }

    @Test
    void loginRejectsWrongPassword() {
        User user = new User();
        user.setPasswordHash("hash");
        when(userRepository.findByEmailIgnoreCase("ada@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "hash")).thenReturn(false);

        assertThatThrownBy(() -> authService.login(new LoginRequest("ada@example.com", "wrong")))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
                    assertThat(ex.getMessage()).isEqualTo(AuthService.BAD_LOGIN);
                });
        verify(tokenService, never()).issue(any());
    }

    @Test
    void refreshRejectsRevokedToken() {
        RefreshToken revoked = token(Instant.now().plusSeconds(3600));
        revoked.setRevokedAt(Instant.now().minusSeconds(5));
        when(refreshTokenRepository.findByTokenHash(TokenService.hash("raw"))).thenReturn(Optional.of(revoked));

        assertThatThrownBy(() -> authService.refresh("raw"))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED));
        verify(tokenService, never()).issue(any());
    }

    @Test
    void refreshRejectsExpiredToken() {
        when(refreshTokenRepository.findByTokenHash(TokenService.hash("raw")))
                .thenReturn(Optional.of(token(Instant.now().minusSeconds(1))));

        assertThatThrownBy(() -> authService.refresh("raw"))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }

    @Test
    void refreshRevokesUsedTokenAndIssuesNewPair() {
        RefreshToken stored = token(Instant.now().plusSeconds(3600));
        User user = new User();
        TokenResponse issued = new TokenResponse("access", "refresh", 900, null);
        when(refreshTokenRepository.findByTokenHash(TokenService.hash("raw"))).thenReturn(Optional.of(stored));
        when(userRepository.findById(stored.getUserId())).thenReturn(Optional.of(user));
        when(tokenService.issue(user)).thenReturn(issued);

        assertThat(authService.refresh("raw")).isSameAs(issued);
        assertThat(stored.getRevokedAt()).isNotNull();
    }

    private static RefreshToken token(Instant expiresAt) {
        RefreshToken token = new RefreshToken();
        token.setUserId(UUID.randomUUID());
        token.setTokenHash(TokenService.hash("raw"));
        token.setExpiresAt(expiresAt);
        return token;
    }
}
