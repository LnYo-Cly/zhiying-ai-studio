package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

public record AgentPendingApprovalPageResponseDTO(
        List<AgentPendingApprovalItemResponseDTO> items,
        long total,
        int page,
        int size
) {
}
