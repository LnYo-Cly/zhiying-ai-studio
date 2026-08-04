package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMessageDao;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public class AgentMessageRepositoryAdapter implements AgentMessageRepository {
    private final IAgentMessageDao dao;
    public AgentMessageRepositoryAdapter(IAgentMessageDao dao) { this.dao = dao; }
    public int insert(AgentMessageEntity entity) { return dao.insert(entity); }
    public List<AgentMessageEntity> listBySession(String sessionId, String userId) { return dao.listBySession(sessionId, userId); }
}
