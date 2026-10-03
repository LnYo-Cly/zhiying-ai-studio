package io.github.lnyocly.zhiying.domain.generation.model;

import java.time.Instant;
import java.util.List;

public record GenerationTask(
        String taskId,
        String projectId,
        String shotId,
        String model,
        int candidateCount,
        String idempotencyKey,
        String requestFingerprint,
        /** W4b 复用指纹:同 project+user 下判定「同语义生成输入」,命中即复用既有产物。 */
        String reuseFingerprint,
        /** Serialized GenerationRequestDTO. The poller submits asynchronously and needs the prompt. */
        String requestPayloadJson,
        /** Submitting user; the async poller resolves BYOK credentials against this owner. */
        String ownerUserId,
        GenerationTaskStatus status,
        String providerTaskId,
        List<GenerationCandidate> candidates,
        GenerationError error,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {
}
