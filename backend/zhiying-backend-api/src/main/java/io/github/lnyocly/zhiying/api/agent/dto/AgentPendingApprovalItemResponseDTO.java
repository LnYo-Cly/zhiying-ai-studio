package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;

/**
 * One OPEN approval wait owned by any user (admin queue, P2). {@code waitId} is
 * the durable harness wait the owner's decision must target; {@code toolName}
 * is the gated tool (workspace_propose_ops / request_generation).
 */
public record AgentPendingApprovalItemResponseDTO(
        String runId,
        String sessionId,
        String userId,
        String waitId,
        String toolName,
        String callId,
        Instant startedAt
) {
}
