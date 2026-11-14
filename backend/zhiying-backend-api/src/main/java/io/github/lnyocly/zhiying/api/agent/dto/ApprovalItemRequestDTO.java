package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.Map;

/**
 * One per-item edit on a generation approval. Prompt/references/target node are
 * host-owned and deliberately absent; the server ignores any client copy of them.
 */
public record ApprovalItemRequestDTO(
        Integer index,
        Boolean selected,
        String modelId,
        Map<String, Object> spec
) {
}
