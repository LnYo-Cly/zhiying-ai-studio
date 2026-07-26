package io.github.lnyocly.zhiying.studio.agent.api;

import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;

public record SendMessageRequest(
        @NotBlank String text,
        List<Attachment> attachments,
        String clientRequestId,
        /** Optional host canvas snapshot for workspace_* tools this turn. */
        Map<String, Object> workspaceSnapshot
) {
    public record Attachment(String kind, String assetId, String nodeId) {
    }

    public SendMessageRequest(String text, List<Attachment> attachments, String clientRequestId) {
        this(text, attachments, clientRequestId, null);
    }
}
