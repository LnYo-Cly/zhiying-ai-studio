package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentRunDao;
import org.springframework.stereotype.Repository;

@Repository
public class AgentRunRepositoryAdapter implements AgentRunRepository {
    private final IAgentRunDao dao;
    public AgentRunRepositoryAdapter(IAgentRunDao dao) { this.dao = dao; }
    public int insert(AgentRunEntity entity) { return dao.insert(entity); }
    public int finish(AgentRunEntity entity) { return dao.finish(entity); }
    public AgentRunEntity findById(String id) { return dao.findById(id); }
}
