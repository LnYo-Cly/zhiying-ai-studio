package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;

public record OpenSessionRequestDTO(
        @NotBlank String workspaceId,
        String projectId,
        String title,
        String modelId,
        List<String> selectedSkillIds,
        /** Session permission mode (read_only | request_approval | auto); default request_approval. */
        String permissionMode
) {
    public OpenSessionRequestDTO(String workspaceId, String projectId, String title, String modelId) {
        this(workspaceId, projectId, title, modelId, null, null);
    }
}
