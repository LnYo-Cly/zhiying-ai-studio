package io.github.lnyocly.zhiying.api.agent.dto;

public record SaveModelCapabilityRequestDTO(
        String capabilityId,
        String modelId,
        String operation,
        String referenceSlot,
        String generationType,
        String parameterSchema,
        boolean enabled
) {
}
