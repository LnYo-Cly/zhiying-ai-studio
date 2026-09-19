package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

import java.time.Instant;

public interface AgentRunRepository {
    int insert(AgentRunEntity entity);
    int finish(AgentRunEntity entity);
    /** @return 1 if cancelled, 0 if not cancellable */
    int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage);
    AgentRunEntity findById(String id);
    /** Latest non-terminal run for a session (running/queued/waiting_user/waiting_approval), or null. */
    AgentRunEntity findLatestOpenBySession(String sessionId, String userId);
    /** The run linked to one durable approval wait (result_json.waitId), any status, or null. */
    AgentRunEntity findByApprovalWaitId(String sessionId, String userId, String waitId);
    /**
     * Close a parked approval run exactly once ({@code status='waiting_approval'} guard is the
     * delivery fence against concurrent duplicate decisions). @return 1 if closed, 0 otherwise.
     */
    int closeApprovalWait(String id, String userId, String resultJson, Instant finishedAt);
}
