package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentAskUserDao;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public class AgentAskUserRepositoryAdapter implements AgentAskUserRepository {
    private final IAgentAskUserDao dao;
    public AgentAskUserRepositoryAdapter(IAgentAskUserDao dao) { this.dao = dao; }
    public int insert(AgentAskUserEntity entity) { return dao.insert(entity); }
    public AgentAskUserEntity findById(String id) { return dao.findById(id); }
    public int answer(AgentAskUserEntity entity) { return dao.answer(entity); }
    public AgentAskUserEntity findPendingByRunId(String runId, String userId) { return dao.findPendingByRunId(runId, userId); }
    public List<AgentAskUserEntity> listPendingBySession(String sessionId, String userId) { return dao.listPendingBySession(sessionId, userId); }
}
