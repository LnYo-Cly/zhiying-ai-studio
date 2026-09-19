package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentRunDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;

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
    public AgentRunEntity findByApprovalWaitId(String sessionId, String userId, String waitId) {
        return dao.findByApprovalWaitId(sessionId, userId, waitId);
    }
    public int closeApprovalWait(String id, String userId, String resultJson, java.time.Instant finishedAt) {
        return dao.closeApprovalWait(id, userId, resultJson, finishedAt);
    }
}
