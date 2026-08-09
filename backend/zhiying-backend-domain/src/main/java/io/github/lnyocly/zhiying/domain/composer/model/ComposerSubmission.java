package io.github.lnyocly.zhiying.domain.composer.model;

import java.time.Instant;

public record ComposerSubmission(
        String submissionId,
        String userId,
        String clientRequestId,
        String quoteId,
        String draftFingerprint,
        String draftJson,
        String status,
        String modality,
        String taskId,
        int reservedCredits,
        int progress,
        int attemptCount,
        String resultJson,
        String errorCode,
        String errorMessage,
        Instant createdAt,
        Instant updatedAt
) {
}
