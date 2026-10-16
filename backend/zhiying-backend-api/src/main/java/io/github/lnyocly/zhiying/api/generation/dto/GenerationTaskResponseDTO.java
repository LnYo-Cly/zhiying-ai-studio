package io.github.lnyocly.zhiying.api.generation.dto;

import java.time.Instant;
import java.util.List;

public record GenerationTaskResponseDTO(
        String schemaVersion,
        String taskId,
        String projectId,
        String shotId,
        String model,
        String status,
        int candidateCount,
        String providerTaskId,
        List<GenerationCandidateResponseDTO> candidates,
        GenerationErrorDTO error,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt,
        int attemptCount,
        /** agent|replay|api — derived from the idempotency key, no schema change. */
        String origin,
        /** Agent intent key (idempotency key minus prefix); null for non-agent rows. */
        String intentKey,
        /** Submitting user; null on legacy rows. */
        String ownerUserId
) {
}
