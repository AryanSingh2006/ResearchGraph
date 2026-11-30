package com.researchgraph.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class AuthDtos {

    //Private constructor prevents accidental object creation of the AuthDtos
    //We need to create the object of the Dtos, not of the AuthDtos
    //Here AuthDtos is used as a container for other Dtos
    private AuthDtos() {
    }

    public record RegisterRequest(
            @NotBlank @Email @Size(max = 320) String email,
            // BCrypt only uses the first 72 bytes, so longer passwords would be silently cut
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotBlank @Size(max = 100) String displayName) {
    }

    public record LoginRequest(@NotBlank String email, @NotBlank String password) {
    }

    public record RefreshRequest(@NotBlank String refreshToken) {
    }

    public record UserResponse(UUID id, String email, String displayName, Instant createdAt) {

        static UserResponse from(User user) {
            return new UserResponse(user.getId(), user.getEmail(), user.getDisplayName(), user.getCreatedAt());
        }
    }

    /** expiresIn is the access token lifetime in seconds. */
    public record TokenResponse(String accessToken, String refreshToken, long expiresIn, UserResponse user) {
    }
}
