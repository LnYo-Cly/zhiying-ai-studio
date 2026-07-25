package io.github.lnyocly.zhiying.studio.agent.api;

import jakarta.validation.constraints.NotBlank;

public record OpenSessionRequest(
        @NotBlank String workspaceId,
        String projectId,
        String title,
        String modelId
) {
}
