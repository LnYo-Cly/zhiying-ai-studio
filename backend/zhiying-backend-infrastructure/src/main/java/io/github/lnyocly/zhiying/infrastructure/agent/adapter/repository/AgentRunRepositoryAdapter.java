package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentRunDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class AgentRunRepositoryAdapter implements AgentRunRepository {
    private final IAgentRunDao dao;
    public AgentRunRepositoryAdapter(IAgentRunDao dao) { this.dao = dao; }
    public int insert(AgentRunEntity entity) { return dao.insert(entity); }
    public int finish(AgentRunEntity entity) { return dao.finish(entity); }
    public int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage) {
        return dao.cancelIfActive(id, userId, finishedAt, errorMessage);
    }
    public AgentRunEntity findById(String id) { return dao.findById(id); }
    public AgentRunEntity findLatestOpenBySession(String sessionId, String userId) {
        return dao.findLatestOpenBySession(sessionId, userId);
    }
    public AgentRunEntity findByWaitId(String sessionId, String userId, String waitId) {
        return dao.findByWaitId(sessionId, userId, waitId);
    }
    public int closeWaitingRun(String id, String userId, String expectedStatus, String resultJson, Instant finishedAt) {
        return dao.closeWaitingRun(id, userId, expectedStatus, resultJson, finishedAt);
    }
    public List<AgentRunEntity> findStaleByStatus(String status, Instant before, int limit) {
        return dao.findStaleByStatus(status, before, limit);
    }
    public List<AgentRunEntity> findStaleRunnableByTrigger(String triggerKind, Instant before, int limit) {
        return dao.findStaleRunnableByTrigger(triggerKind, before, limit);
    }
    public int claimStaleRedrive(String id, String userId, long redriveAtEpochMs, long staleBeforeEpochMs) {
        return dao.claimStaleRedrive(id, userId, redriveAtEpochMs, staleBeforeEpochMs);
    }
    public List<AgentRunEntity> listByStatus(String status, int offset, int limit) {
        return dao.listByStatus(status, offset, limit);
    }
    public long countByStatus(String status) {
        return dao.countByStatus(status);
    }
}
