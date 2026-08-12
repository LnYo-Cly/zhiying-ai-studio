package io.github.lnyocly.zhiying.api.identity.dto;

public record AuthSessionResponseDTO(
        String schemaVersion,
        String accessToken,
        String refreshToken,
        String tokenType,
        long accessExpiresInSeconds,
        long refreshExpiresInSeconds,
        UserResponseDTO user
) {
}
