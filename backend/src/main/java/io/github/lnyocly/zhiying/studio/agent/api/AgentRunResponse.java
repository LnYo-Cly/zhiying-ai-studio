package io.github.lnyocly.zhiying.studio.agent.api;

import java.time.Instant;

public record AgentRunResponse(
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
