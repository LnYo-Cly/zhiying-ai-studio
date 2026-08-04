package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.constraints.NotBlank;

public record OpenSessionRequestDTO(
        @NotBlank String workspaceId,
        String projectId,
        String title,
        String modelId
) {
}
