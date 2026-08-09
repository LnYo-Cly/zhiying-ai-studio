package io.github.lnyocly.zhiying.api.agent.dto;

public record ModelDefinitionResponseDTO(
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
        int creditCost,
        String minModelTier
) {
}
