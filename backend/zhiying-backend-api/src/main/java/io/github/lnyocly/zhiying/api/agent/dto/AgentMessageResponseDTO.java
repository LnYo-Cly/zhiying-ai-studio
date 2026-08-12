package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;
import java.util.Map;

public record AgentMessageResponseDTO(
        String id,
        String sessionId,
        String role,
        Map<String, Object> content,
        Instant createdAt
) {
}
