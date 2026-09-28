package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

public record AgentApprovalResolutionPageResponseDTO(
        List<AgentApprovalResolutionItemResponseDTO> items,
        long total,
        int page,
        int size
) {
}
