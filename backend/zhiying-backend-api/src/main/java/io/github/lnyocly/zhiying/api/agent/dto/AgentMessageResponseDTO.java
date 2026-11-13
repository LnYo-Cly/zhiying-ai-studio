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
        // Y3-PR1：服务商报告的缓存/推理桶；未上报为 null（前端显示「—」，不补 0）
        Integer cacheReadTokens,
        Integer cacheCreationTokens,
        Integer reasoningTokens,
        // 本回合实际扣费积分（billing_credit_ledger，ref_type=agent_turn）；无扣费为 null
        Long creditsCharged,
        Instant createdAt
) {
}
