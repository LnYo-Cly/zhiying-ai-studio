package io.github.lnyocly.zhiying.identity.api;

public record AuthSessionResponse(
        String schemaVersion,
        String accessToken,
        String refreshToken,
        String tokenType,
        long accessExpiresInSeconds,
        long refreshExpiresInSeconds,
        UserResponse user
) {
}
