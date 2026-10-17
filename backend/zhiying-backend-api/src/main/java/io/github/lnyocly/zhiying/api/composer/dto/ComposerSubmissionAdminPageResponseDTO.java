package io.github.lnyocly.zhiying.api.composer.dto;

import java.time.Instant;
import java.util.List;

/** Admin audit page over composer_submission (P3 gap 6): cross-user, newest first. */
public record ComposerSubmissionAdminPageResponseDTO(
        List<ComposerSubmissionAdminItemDTO> items,
        long total,
        int page,
        int size
) {
    public record ComposerSubmissionAdminItemDTO(
            String submissionId,
            String userId,
            String status,
            String modality,
            String taskId,
            int reservedCredits,
            int progress,
            int attemptCount,
            String errorCode,
            String errorMessage,
            Instant createdAt,
            Instant updatedAt
    ) {
    }
}
