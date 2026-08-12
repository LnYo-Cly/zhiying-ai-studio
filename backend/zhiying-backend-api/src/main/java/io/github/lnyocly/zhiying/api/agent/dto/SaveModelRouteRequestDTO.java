package io.github.lnyocly.zhiying.api.agent.dto;

public record SaveModelRouteRequestDTO(
        String routeId,
        String modelId,
        String providerInstanceId,
        String credentialId,
        String modality,
        String operation,
        Integer priority,
        boolean enabled,
        String metadataJson
) {
}
