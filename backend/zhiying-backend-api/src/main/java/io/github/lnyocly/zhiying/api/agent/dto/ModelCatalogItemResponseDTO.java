package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.Map;

public record ModelCatalogItemResponseDTO(
        String id,
        String modality,
        String providerId,
        String protocol,
        String displayName,
        Integer contextWindowTokens,
        boolean supportsVision,
        boolean supportsTools,
        boolean enabled,
        Map<String, Object> metadata
) {
}
