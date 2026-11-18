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
        String ownerUserId,
        /** Y9-G14: 参考包提示词摘要（≤240 字符）；null 表示没有提示词。 */
        String promptSummary,
        /** Y9-G14: 原始参考媒体 URI 或 asset:&lt;id&gt;；最多 8 条，data: 内联只留占位。 */
        List<String> referenceUris
) {
    /**
     * Compatibility constructor for the pre-Y9 shape: existing tests and call sites
     * that build 17 fields keep compiling and simply omit the new admin detail.
     */
    public GenerationTaskResponseDTO(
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
            String origin,
            String intentKey,
            String ownerUserId
    ) {
        this(schemaVersion, taskId, projectId, shotId, model, status, candidateCount,
                providerTaskId, candidates, error, createdAt, updatedAt, completedAt, attemptCount,
                origin, intentKey, ownerUserId, null, null);
    }
}
