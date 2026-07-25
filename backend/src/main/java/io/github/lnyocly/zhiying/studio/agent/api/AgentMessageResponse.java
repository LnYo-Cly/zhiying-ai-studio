package io.github.lnyocly.zhiying.studio.agent.api;

import java.time.Instant;
import java.util.Map;

public record AgentMessageResponse(
        String id,
        String sessionId,
        String role,
        Map<String, Object> content,
        Instant createdAt
) {
}
