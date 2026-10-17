package io.github.lnyocly.zhiying.api.composer.dto;

import java.time.Instant;

/**
 * Admin audit detail of one composer submission: the submitted draft and the
 * provider result JSON are included verbatim (they are the audit payload).
 */
public record ComposerSubmissionAdminDetailResponseDTO(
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
