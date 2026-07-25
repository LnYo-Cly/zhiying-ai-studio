package io.github.lnyocly.zhiying.studio.agent.api;

import java.util.Map;

public record ModelCatalogItemResponse(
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
