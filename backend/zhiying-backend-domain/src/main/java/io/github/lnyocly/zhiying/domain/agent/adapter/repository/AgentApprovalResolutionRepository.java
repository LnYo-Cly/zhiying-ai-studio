package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;

import java.util.List;

/**
 * Terminal resolution history of durable APPROVAL waits. Writes are
 * wait-id-idempotent: a delivery/cancel replay must not duplicate the row.
 */
public interface AgentApprovalResolutionRepository {

    /** @return 1 when the row was inserted, 0 when a row for the wait already exists. */
    int insertIfAbsent(AgentApprovalResolutionEntity entity);

    /**
     * Admin history view, newest first. {@code runId} matches either the parked
     * run or the resume run minted by the delivery.
     */
    List<AgentApprovalResolutionEntity> list(String userId, String sessionId, String runId,
                                             String verdict, int offset, int limit);

    long count(String userId, String sessionId, String runId, String verdict);
}
