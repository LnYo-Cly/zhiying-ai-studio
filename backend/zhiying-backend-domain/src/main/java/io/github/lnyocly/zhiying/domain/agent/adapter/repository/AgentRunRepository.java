package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

public interface AgentRunRepository {
    int insert(AgentRunEntity entity);
    int finish(AgentRunEntity entity);
    AgentRunEntity findById(String id);
}
