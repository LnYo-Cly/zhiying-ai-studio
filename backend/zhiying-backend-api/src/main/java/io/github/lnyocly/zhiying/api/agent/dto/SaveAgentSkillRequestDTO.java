package io.github.lnyocly.zhiying.api.agent.dto;

public record SaveAgentSkillRequestDTO(
        String id,
        String runtimeName,
        String displayName,
        String description,
        String iconAssetId,
        String category,
        Integer priceCredits,
        Boolean enabled,
        Boolean disableModelInvocation,
        Integer sortOrder,
        String content
) {
}
