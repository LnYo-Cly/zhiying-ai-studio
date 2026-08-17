package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import java.time.Instant;
import java.util.List;

public interface AgentSessionRepository {
    AgentSessionEntity findActive(String userId, String workspaceId);
    AgentSessionEntity findById(String id);
    List<AgentSessionEntity> listByWorkspace(String userId, String workspaceId);
    int insert(AgentSessionEntity entity);
    int updateStatus(String id, String userId, String status, Instant updatedAt);
    int updateTitle(String id, String userId, String title, Instant updatedAt);
    int updateAi4jSessionId(String id, String userId, String ai4jSessionId, Instant updatedAt);
    int updateMetadataJson(String id, String userId, String metadataJson, Instant updatedAt);
}
