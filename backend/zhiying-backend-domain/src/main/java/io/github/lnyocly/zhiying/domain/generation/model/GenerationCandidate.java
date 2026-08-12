package io.github.lnyocly.zhiying.domain.generation.model;

import java.util.Map;

public record GenerationCandidate(
        String candidateId,
        GenerationTaskStatus status,
        String videoUri,
        String thumbnailUri,
        String tailFrameUri,
        Long durationMs,
        String model,
        Map<String, Object> providerMetadata
) {
}
