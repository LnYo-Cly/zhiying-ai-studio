package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record AgentMessageResponseDTO(
        String id,
        String sessionId,
        String role,
        Map<String, Object> content,
        // v1.1 parts model (studio-agent-api-v1 §10.1): text/reasoning/tool/task/source/file
        // segments the FE renders directly; `content` stays as the derived v1 shape.
        List<Map<String, Object>> parts,
        // 每回合 token 用量（assistant 消息；Context 用量环数据源）
        Integer tokenInput,
        Integer tokenOutput,
        Instant createdAt
) {
}
