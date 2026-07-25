package io.github.lnyocly.zhiying.studio.agent.api;

import java.time.Instant;

public record AgentSessionResponse(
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
