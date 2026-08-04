package io.github.lnyocly.zhiying.api.identity.dto;

public record EmailVerificationSentResponseDTO(
        String schemaVersion,
        String email,
        long expiresInSeconds
) {
}
