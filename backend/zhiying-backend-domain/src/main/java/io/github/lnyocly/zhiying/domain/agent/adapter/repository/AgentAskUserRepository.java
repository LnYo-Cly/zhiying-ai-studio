package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import java.util.List;

public interface AgentAskUserRepository {
    int insert(AgentAskUserEntity entity);
    AgentAskUserEntity findById(String id);
    int answer(AgentAskUserEntity entity);
    AgentAskUserEntity findPendingByRunId(String runId, String userId);
    List<AgentAskUserEntity> listPendingBySession(String sessionId, String userId);
}
