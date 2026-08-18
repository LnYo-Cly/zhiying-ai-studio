package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentSessionDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class AgentSessionRepositoryAdapter implements AgentSessionRepository {
    private final IAgentSessionDao dao;
    public AgentSessionRepositoryAdapter(IAgentSessionDao dao) { this.dao = dao; }
    public AgentSessionEntity findActive(String userId, String workspaceId) { return dao.findActive(userId, workspaceId); }
    public AgentSessionEntity findById(String id) { return dao.findById(id); }
    public List<AgentSessionEntity> listByWorkspace(String userId, String workspaceId) { return dao.listByWorkspace(userId, workspaceId); }
    public int insert(AgentSessionEntity entity) { return dao.insert(entity); }
    public int updateStatus(String id, String userId, String status, Instant updatedAt) { return dao.updateStatus(id, userId, status, updatedAt); }
    public int updateTitle(String id, String userId, String title, Instant updatedAt) { return dao.updateTitle(id, userId, title, updatedAt); }
    public int updateAi4jSessionId(String id, String userId, String ai4jSessionId, Instant updatedAt) { return dao.updateAi4jSessionId(id, userId, ai4jSessionId, updatedAt); }
    public int updateMetadataJson(String id, String userId, String metadataJson, Instant updatedAt) { return dao.updateMetadataJson(id, userId, metadataJson, updatedAt); }
}
