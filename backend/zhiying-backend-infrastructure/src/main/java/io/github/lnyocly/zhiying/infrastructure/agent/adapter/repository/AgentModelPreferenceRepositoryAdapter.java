package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentModelPreferenceRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentModelPreferenceDao;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

/** Short TTL bounded read cache; writes update the exact key so a level switch applies on the next turn. */
@Repository
public class AgentModelPreferenceRepositoryAdapter implements AgentModelPreferenceRepository {
    static final long TTL_MILLIS = 60_000L;
    static final int DEFAULT_MAX_CACHE_ENTRIES = 10_000;

    private final IAgentModelPreferenceDao dao;
    private final int maxEntries;
    private final LongSupplier clock;
    private final ConcurrentHashMap<String, CachedLevel> cache = new ConcurrentHashMap<>();

    @Autowired
    public AgentModelPreferenceRepositoryAdapter(IAgentModelPreferenceDao dao) {
        this(dao, DEFAULT_MAX_CACHE_ENTRIES, System::currentTimeMillis);
    }

    AgentModelPreferenceRepositoryAdapter(IAgentModelPreferenceDao dao, int maxEntries, LongSupplier clock) {
        this.dao = dao;
        this.maxEntries = Math.max(1, maxEntries);
        this.clock = clock;
    }

    @Override
    public ThinkingLevel find(String userId, String modelId) {
        if (userId == null || modelId == null) {
            return null;
        }
        String key = key(userId, modelId);
        CachedLevel cached = cache.get(key);
        long now = clock.getAsLong();
        if (cached != null && cached.expiresAt() > now) {
            return cached.level();
        }
        ThinkingLevel loaded = ThinkingLevel.fromWire(dao.findThinkingLevel(userId, modelId));
        putBounded(key, new CachedLevel(loaded, now + TTL_MILLIS), now);
        return loaded;
    }

    @Override
    public void save(String userId, String modelId, ThinkingLevel level) {
        if (userId == null || modelId == null || level == null) {
            return;
        }
        dao.upsertThinkingLevel(userId, modelId, level.name());
        long now = clock.getAsLong();
        putBounded(key(userId, modelId), new CachedLevel(level, now + TTL_MILLIS), now);
    }

    int cacheSize() {
        return cache.size();
    }

    private void putBounded(String key, CachedLevel entry, long now) {
        if (!cache.containsKey(key) && cache.size() >= maxEntries) {
            cache.entrySet().removeIf(existing -> existing.getValue().expiresAt() <= now);
            if (cache.size() >= maxEntries) {
                cache.clear();
            }
        }
        cache.put(key, entry);
    }

    private static String key(String userId, String modelId) {
        return userId + "|" + modelId;
    }

    private record CachedLevel(ThinkingLevel level, long expiresAt) {
    }
}
