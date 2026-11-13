package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;

/** Per-user, per-model thinking preference; scoped by the caller's user id. */
public interface AgentModelPreferenceRepository {
    ThinkingLevel find(String userId, String modelId);

    void save(String userId, String modelId, ThinkingLevel level);
}
