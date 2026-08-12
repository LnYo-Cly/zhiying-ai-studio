package io.github.lnyocly.zhiying.api.generation.dto;

import java.util.Map;

public record GenerationCandidateResponseDTO(
        String candidateId,
        String status,
        String videoUri,
        String thumbnailUri,
        String tailFrameUri,
        Long durationMs,
        String model,
        Map<String, Object> providerMetadata
) {
}
