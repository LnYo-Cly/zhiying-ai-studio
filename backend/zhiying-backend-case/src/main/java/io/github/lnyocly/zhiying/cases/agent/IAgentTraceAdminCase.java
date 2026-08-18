package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceDetailResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTracePageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceReplayResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceSummaryResponseDTO;

import java.time.Instant;

/** Admin agent-trace queries (studio-agent-api-v1 §11.2). RBAC is enforced on /api/v1/admin/**. */
public interface IAgentTraceAdminCase {

    AgentTracePageResponseDTO list(String userId, String sessionId, String runId, String status,
                                   boolean errorOnly, Instant from, Instant to, int page, int pageSize);

    AgentTraceDetailResponseDTO detail(String traceId);

    AgentTraceSummaryResponseDTO summary(Instant from, Instant to);

    AgentTraceReplayResponseDTO replay(String runId);
}
