package io.github.lnyocly.zhiying.studio.agent.api;

import jakarta.validation.constraints.NotBlank;
import java.util.List;

public record SendMessageRequest(
        @NotBlank String text,
        List<Attachment> attachments,
        String clientRequestId
) {
    public record Attachment(String kind, String assetId, String nodeId) {
    }
}
