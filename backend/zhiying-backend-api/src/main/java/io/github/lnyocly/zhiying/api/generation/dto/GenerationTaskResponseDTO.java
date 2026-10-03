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
        int attemptCount
) {
}
