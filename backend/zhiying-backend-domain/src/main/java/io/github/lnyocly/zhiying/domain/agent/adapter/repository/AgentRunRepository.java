package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

import java.time.Instant;
import java.util.List;

public interface AgentRunRepository {
    int insert(AgentRunEntity entity);
    int finish(AgentRunEntity entity);
    /** @return 1 if cancelled, 0 if not cancellable */
    int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage);
    AgentRunEntity findById(String id);
    /** Latest non-terminal run for a session (running/queued/waiting_*), or null. */
    AgentRunEntity findLatestOpenBySession(String sessionId, String userId);
    /** The run linked to one durable wait (result_json.waitId), any status, or null. */
    AgentRunEntity findByWaitId(String sessionId, String userId, String waitId);
    /**
     * Close a parked wait run exactly once ({@code status=expectedStatus} guard is the
     * delivery fence against concurrent duplicate deliveries). @return 1 if closed, 0 otherwise.
     */
    int closeWaitingRun(String id, String userId, String expectedStatus, String resultJson, Instant finishedAt);
    /** Parked runs of one status older than the grace cutoff (zombie sweeper). */
    List<AgentRunEntity> findStaleByStatus(String status, Instant before, int limit);
    /** Stale resumable runs (queued/running) of one trigger kind older than the grace cutoff. */
    List<AgentRunEntity> findStaleRunnableByTrigger(String triggerKind, Instant before, int limit);
    /**
     * CAS claim before a sweeper re-drive: stamps {@code result_json.redriveAt} and marks
     * the run running. A duplicate sweep inside the grace window gets 0 and must not
     * submit another turn; once the stamp is older than {@code staleBeforeEpochMs} the
     * claim re-arms, so a crash between claim and turn is recovered on a later sweep.
     */
    int claimStaleRedrive(String id, String userId, long redriveAtEpochMs, long staleBeforeEpochMs);
    /** Cross-user queue (P2 admin): all runs of one status, oldest first, paged. */
    List<AgentRunEntity> listByStatus(String status, int offset, int limit);
    /** Cross-user queue total for one status. */
    long countByStatus(String status);
}
