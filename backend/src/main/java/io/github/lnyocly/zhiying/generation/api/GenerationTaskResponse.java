package io.github.lnyocly.zhiying.generation.api;

import io.github.lnyocly.zhiying.generation.domain.GenerationError;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;

import java.time.Instant;
import java.util.List;

public record GenerationTaskResponse(
        String schemaVersion,
        String taskId,
        String projectId,
        String shotId,
        String model,
        GenerationTaskStatus status,
        int candidateCount,
        String providerTaskId,
        List<GenerationCandidateResponse> candidates,
        GenerationError error,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {
}
