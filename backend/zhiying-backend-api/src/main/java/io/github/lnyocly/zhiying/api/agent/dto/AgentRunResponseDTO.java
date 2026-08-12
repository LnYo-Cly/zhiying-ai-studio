package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;

public record AgentRunResponseDTO(
        String id,
        String sessionId,
        String status,
        String triggerKind,
        String errorCode,
        String errorMessage,
        Instant startedAt,
        Instant finishedAt
) {
}
