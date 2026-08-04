package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import java.util.List;

public interface AgentMessageRepository {
    int insert(AgentMessageEntity entity);
    List<AgentMessageEntity> listBySession(String sessionId, String userId);
}
