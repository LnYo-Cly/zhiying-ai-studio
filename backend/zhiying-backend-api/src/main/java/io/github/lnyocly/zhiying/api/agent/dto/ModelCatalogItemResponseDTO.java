package io.github.lnyocly.zhiying.api.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.Map;

@JsonInclude(JsonInclude.Include.NON_NULL)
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
        Map<String, Object> metadata,
        Integer creditCost,
        String minModelTier,
        Map<String, Object> composerCapabilities
) {
    public ModelCatalogItemResponseDTO(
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
        this(id, modality, providerId, protocol, displayName, contextWindowTokens,
                supportsVision, supportsTools, enabled, metadata, null, null, null);
    }
}
