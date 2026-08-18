package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;

/** Root-span summary row of the admin trace list (studio-agent-api-v1 §11.2). */
public record AgentTraceListItemResponseDTO(
        String traceId,
        String runId,
        String sessionId,
        String userId,
        String name,
        String status,
        String error,
        Instant startedAt,
        Long durationMs,
        Long spanCount
) {
}
