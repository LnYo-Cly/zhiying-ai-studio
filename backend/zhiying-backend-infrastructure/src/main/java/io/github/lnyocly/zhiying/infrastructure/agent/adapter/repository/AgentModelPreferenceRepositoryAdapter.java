package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentModelPreferenceRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentModelPreferenceDao;
import org.springframework.stereotype.Repository;

import java.util.concurrent.ConcurrentHashMap;

/** Short TTL read cache; writes invalidate the exact key so a level switch applies on the next turn. */
@Repository
public class AgentModelPreferenceRepositoryAdapter implements AgentModelPreferenceRepository {
    private static final long TTL_MILLIS = 60_000L;

    private final IAgentModelPreferenceDao dao;
    private final ConcurrentHashMap<String, CachedLevel> cache = new ConcurrentHashMap<>();

    public AgentModelPreferenceRepositoryAdapter(IAgentModelPreferenceDao dao) {
        this.dao = dao;
    }

    @Override
    public ThinkingLevel find(String userId, String modelId) {
        if (userId == null || modelId == null) {
            return null;
        }
        String key = key(userId, modelId);
        CachedLevel cached = cache.get(key);
        long now = System.currentTimeMillis();
        if (cached != null && cached.expiresAt() > now) {
            return cached.level();
        }
        ThinkingLevel loaded = ThinkingLevel.fromWire(dao.findThinkingLevel(userId, modelId));
        cache.put(key, new CachedLevel(loaded, now + TTL_MILLIS));
        return loaded;
    }

    @Override
    public void save(String userId, String modelId, ThinkingLevel level) {
        if (userId == null || modelId == null || level == null) {
            return;
        }
        dao.upsertThinkingLevel(userId, modelId, level.name());
        cache.put(key(userId, modelId), new CachedLevel(level, System.currentTimeMillis() + TTL_MILLIS));
    }

    private static String key(String userId, String modelId) {
        return userId + "|" + modelId;
    }

    private record CachedLevel(ThinkingLevel level, long expiresAt) {
    }
}
