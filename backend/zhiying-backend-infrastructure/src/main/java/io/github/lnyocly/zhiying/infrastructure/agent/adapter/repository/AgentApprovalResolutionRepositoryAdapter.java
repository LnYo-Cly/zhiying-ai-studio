package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentApprovalResolutionDao;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class AgentApprovalResolutionRepositoryAdapter implements AgentApprovalResolutionRepository {

    private final IAgentApprovalResolutionDao dao;

    public AgentApprovalResolutionRepositoryAdapter(IAgentApprovalResolutionDao dao) {
        this.dao = dao;
    }

    @Override
    public int insertIfAbsent(AgentApprovalResolutionEntity entity) {
        return dao.insertIfAbsent(entity);
    }

    @Override
    public List<AgentApprovalResolutionEntity> list(String userId, String sessionId, String runId,
                                                    String verdict, int offset, int limit) {
        return dao.list(userId, sessionId, runId, verdict, offset, limit);
    }

    @Override
    public long count(String userId, String sessionId, String runId, String verdict) {
        return dao.count(userId, sessionId, runId, verdict);
    }
}
