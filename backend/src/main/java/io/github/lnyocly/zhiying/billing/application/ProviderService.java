package io.github.lnyocly.zhiying.billing.application;

import io.github.lnyocly.zhiying.billing.persistence.ProviderMapper;
import io.github.lnyocly.zhiying.billing.persistence.ProviderRow;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Database-backed provider registry with in-memory caching.
 *
 * <p>Replaces application.yml provider config for both the LLM gateway and generation adapters.
 * Falls back to yml properties when a provider is not in the DB yet — this allows incremental
 * migration without breaking existing deployments.
 */
@Service
public class ProviderService {

    private static final Logger log = LoggerFactory.getLogger(ProviderService.class);

    public record ResolvedProvider(String id, String baseUrl, String apiKey) {
        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank()
                    && apiKey != null && !apiKey.isBlank();
        }
    }

    private final ProviderMapper mapper;
    private final CryptoService crypto;
    private final Map<String, ResolvedProvider> cache = new ConcurrentHashMap<>();
    private volatile long cacheTimestamp = 0;
    private static final long CACHE_TTL_MS = 30_000;

    public ProviderService(ProviderMapper mapper, CryptoService crypto) {
        this.mapper = mapper;
        this.crypto = crypto;
    }

    /** Resolve a provider by id. Returns null if not found or disabled. */
    public ResolvedProvider resolve(String providerId) {
        if (providerId == null) return null;
        refreshCacheIfNeeded();
        return cache.get(providerId.toLowerCase(java.util.Locale.ROOT));
    }

    public List<ProviderRow> listAll() {
        return mapper.listAll();
    }

    /** Admin: create or update a provider. The API key is encrypted before storage. */
    public void save(String id, String displayName, String baseUrl, String apiKey,
                     boolean enabled, int sortOrder) {
        if (id == null || id.isBlank() || displayName == null || displayName.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "Provider ID 和显示名称不能为空", false);
        }
        ProviderRow existing = mapper.findById(id);
        String cipher;
        if (apiKey == null || apiKey.isBlank()) {
            if (existing == null || existing.getApiKeyCipher() == null || existing.getApiKeyCipher().isBlank()) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "provider_api_key_required", "新 Provider 必须提供 API Key", false);
            }
            cipher = existing.getApiKeyCipher();
        } else {
            cipher = crypto.encrypt(apiKey);
        }
        mapper.upsert(id, displayName, baseUrl, cipher, enabled, sortOrder, Instant.now());
        invalidateCache();
        log.info("provider {} saved (enabled={})", id, enabled);
    }

    /** Admin: delete a provider. */
    public boolean delete(String id) {
        int deleted = mapper.deleteById(id);
        if (deleted > 0) invalidateCache();
        return deleted > 0;
    }

    public void invalidateCache() {
        cache.clear();
        cacheTimestamp = 0;
    }

    private void refreshCacheIfNeeded() {
        if (System.currentTimeMillis() - cacheTimestamp < CACHE_TTL_MS) return;
        cache.clear();
        try {
            for (ProviderRow row : mapper.listEnabled()) {
                try {
                    String apiKey = crypto.decrypt(row.getApiKeyCipher());
                    cache.put(row.getId().toLowerCase(java.util.Locale.ROOT),
                            new ResolvedProvider(row.getId(), row.getBaseUrl(), apiKey));
                } catch (Exception ex) {
                    log.warn("cannot decrypt key for provider {}: {}", row.getId(), ex.toString());
                }
            }
        } catch (Exception ex) {
            log.warn("provider cache refresh failed: {}", ex.toString());
        }
        cacheTimestamp = System.currentTimeMillis();
    }
}
