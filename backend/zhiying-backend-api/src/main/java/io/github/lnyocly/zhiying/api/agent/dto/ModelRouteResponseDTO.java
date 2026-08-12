package io.github.lnyocly.zhiying.api.agent.dto;

public record ModelRouteResponseDTO(
        String routeId,
        String modelId,
        String providerInstanceId,
        String credentialId,
        String modality,
        String operation,
        int priority,
        boolean enabled,
        String metadataJson
) {
}
