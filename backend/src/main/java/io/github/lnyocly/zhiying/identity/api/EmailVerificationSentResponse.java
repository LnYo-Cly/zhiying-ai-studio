package io.github.lnyocly.zhiying.identity.api;

public record EmailVerificationSentResponse(
        String schemaVersion,
        String email,
        long expiresInSeconds
) {
}
