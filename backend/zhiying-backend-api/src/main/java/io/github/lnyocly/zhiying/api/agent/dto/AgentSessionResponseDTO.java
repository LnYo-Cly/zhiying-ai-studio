package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;

public record AgentSessionResponseDTO(
        String id,
        String workspaceId,
        String projectId,
        String title,
        String status,
        String providerId,
        String modelId,
        String protocol,
        Instant createdAt,
        Instant updatedAt,
        Instant lastMessageAt
) {
}
