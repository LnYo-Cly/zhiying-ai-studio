package io.github.lnyocly.zhiying.generation.api;

import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;

import java.util.Map;

public record GenerationCandidateResponse(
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
