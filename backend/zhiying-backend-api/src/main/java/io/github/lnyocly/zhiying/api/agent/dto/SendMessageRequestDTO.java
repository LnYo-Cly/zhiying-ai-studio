package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;

public record SendMessageRequestDTO(
        @NotBlank String text,
        List<Attachment> attachments,
        String clientRequestId,
        List<String> selectedSkillIds,
        /** Optional host canvas snapshot for workspace_* tools this turn. */
        Map<String, Object> workspaceSnapshot,
        /** Session permission mode (read_only | request_approval | auto); null keeps the session value. */
        String permissionMode
) {
    public record Attachment(String kind, String assetId, String nodeId) {
    }

    public SendMessageRequestDTO(String text, List<Attachment> attachments, String clientRequestId) {
        this(text, attachments, clientRequestId, null, null, null);
    }

    public SendMessageRequestDTO(String text, List<Attachment> attachments, String clientRequestId,
                                 Map<String, Object> workspaceSnapshot) {
        this(text, attachments, clientRequestId, null, workspaceSnapshot, null);
    }
}
