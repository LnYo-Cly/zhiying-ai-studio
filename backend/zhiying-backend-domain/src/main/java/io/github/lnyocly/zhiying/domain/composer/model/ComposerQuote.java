package io.github.lnyocly.zhiying.domain.composer.model;

import java.time.Instant;

public record ComposerQuote(
        String quoteId,
        String userId,
        String clientRequestId,
        String draftFingerprint,
        String draftJson,
        String projectId,
        String nodeId,
        String modelId,
        String modality,
        String operation,
        int estimatedCredits,
        int balance,
        Instant expiresAt,
        String warningsJson,
        Instant createdAt
) {
}
