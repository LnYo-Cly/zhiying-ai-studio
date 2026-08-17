package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

import java.time.Instant;

public interface AgentRunRepository {
    int insert(AgentRunEntity entity);
    int finish(AgentRunEntity entity);
    /** @return 1 if cancelled, 0 if not cancellable */
    int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage);
    AgentRunEntity findById(String id);
    /** Latest non-terminal run for a session (running/queued/waiting_user), or null. */
    AgentRunEntity findLatestOpenBySession(String sessionId, String userId);
}
