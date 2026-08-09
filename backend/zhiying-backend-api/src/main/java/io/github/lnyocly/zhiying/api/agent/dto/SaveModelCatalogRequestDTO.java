package io.github.lnyocly.zhiying.api.agent.dto;

public record SaveModelCatalogRequestDTO(
        String id,
        String modality,
        String providerInstanceId,
        String protocol,
        String displayName,
        Integer contextWindowTokens,
        boolean supportsVision,
        boolean supportsTools,
        boolean enabled,
        String metadataJson,
        Integer creditCost,
        String minModelTier
) {
}
