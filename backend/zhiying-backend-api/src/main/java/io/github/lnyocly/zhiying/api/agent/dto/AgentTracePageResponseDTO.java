package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

public record AgentTracePageResponseDTO(
        List<AgentTraceListItemResponseDTO> items,
        long total,
        int page,
        int size
) {
}
