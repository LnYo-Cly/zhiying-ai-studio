package io.github.lnyocly.zhiying.api.agent.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.Map;

/**
 * Decision payload for a durable APPROVAL wait. {@code decision} is "approve" or
 * "reject"; {@code workspaceSnapshot} is the post-apply canvas state the resumed
 * turn should see (optional; the host sends it after applying approved ops).
 */
public record ApprovalDecisionRequestDTO(
        @NotBlank String decision,
        String note,
        Map<String, Object> workspaceSnapshot
) {
}
