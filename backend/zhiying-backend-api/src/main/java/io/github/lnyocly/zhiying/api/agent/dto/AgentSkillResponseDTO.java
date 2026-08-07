package io.github.lnyocly.zhiying.api.agent.dto;

public record AgentSkillResponseDTO(
        String id,
        String runtimeName,
        String displayName,
        String description,
        String iconAssetId,
        String category,
        int priceCredits,
        boolean enabled,
        boolean disableModelInvocation,
        int sortOrder,
        String content
) {
}
