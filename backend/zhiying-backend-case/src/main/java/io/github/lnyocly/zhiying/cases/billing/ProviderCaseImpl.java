package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class ProviderCaseImpl implements IProviderCase {
    private static final Logger log = LoggerFactory.getLogger(ProviderCaseImpl.class);
    private static final long CACHE_TTL_MS = 30_000;

    public record ResolvedProvider(String id, String baseUrl, String apiKey) {
        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank() && apiKey != null && !apiKey.isBlank();
        }
    }

    private final ProviderRepository providers;
    private final ProviderSecretCipher crypto;
    private final Map<String, ResolvedProvider> cache = new ConcurrentHashMap<>();
    private volatile long cacheTimestamp;

    public ProviderCaseImpl(ProviderRepository providers, ProviderSecretCipher crypto) {
        this.providers = providers;
        this.crypto = crypto;
    }

    public ResolvedProvider resolve(String providerId) {
        if (providerId == null) return null;
        refreshCacheIfNeeded();
        return cache.get(providerId.toLowerCase(java.util.Locale.ROOT));
    }

    public List<ProviderEntity> listAll() {
        return providers.listAll();
    }

    public List<ProviderResponseDTO> listAllResponses() {
        return listAll().stream()
                .map(provider -> new ProviderResponseDTO(
                        provider.getId(),
                        provider.getPlatformCode(),
                        provider.getDisplayName(),
                        provider.getBaseUrl(),
                        provider.getApiKeyCipher() != null && !provider.getApiKeyCipher().isBlank(),
                        provider.getCredentialCount(),
                        provider.isEnabled(),
                        provider.getSortOrder()))
                .toList();
    }

    public void save(String id, String platformCode, String displayName, String baseUrl, String apiKey,
                     String credentialName, String credentialPurpose, boolean enabled, int sortOrder) {
        save(id, platformCode, displayName, baseUrl, apiKey, credentialName, credentialPurpose, enabled, sortOrder, id);
    }

    @Override
    public void save(String id, String platformCode, String displayName, String baseUrl, String apiKey,
                     String credentialName, String credentialPurpose, boolean enabled, int sortOrder,
                     String channelName) {
        if (id == null || id.isBlank() || displayName == null || displayName.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "Provider ID 和显示名称不能为空", false);
        }
        String normalizedPlatform = platformCode == null || platformCode.isBlank()
                ? "openai" : platformCode.trim().toLowerCase(java.util.Locale.ROOT);
        String normalizedCredential = credentialName == null || credentialName.isBlank()
                ? "default" : credentialName.trim();
        String normalizedPurpose = credentialPurpose == null || credentialPurpose.isBlank()
                ? "general" : credentialPurpose.trim().toLowerCase(java.util.Locale.ROOT);
        if (!List.of("general", "text", "image", "video", "audio").contains(normalizedPurpose)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "credentialPurpose 不受支持", false);
        }
        ProviderEntity existing = providers.findById(id);
        String cipher = apiKey == null || apiKey.isBlank() ? null : crypto.encrypt(apiKey);
        if (cipher == null && (existing == null || existing.getApiKeyCipher() == null || existing.getApiKeyCipher().isBlank())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "provider_api_key_required", "新 Provider 必须提供 API Key", false);
        }
        Instant now = Instant.now();
        String normalizedChannel = channelName != null && !channelName.isBlank() ? channelName : id;
        if (providers.upsert(id, normalizedPlatform, displayName, baseUrl, normalizedChannel, enabled, sortOrder, now) != 1) {
            throw new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, "provider_platform_not_found",
                    "Provider 对应的平台不存在，未写入凭据。", false);
        }
        if (cipher != null) {
            providers.upsertCredential(id, normalizedCredential, normalizedPurpose, cipher, enabled, sortOrder, now);
        }
        invalidateCache();
        log.info("provider instance {} saved (platform={}, enabled={})", id, normalizedPlatform, enabled);
    }

    /** Compatibility overload for existing admin/bootstrap callers. */
    public void save(String id, String displayName, String baseUrl, String apiKey,
                     boolean enabled, int sortOrder) {
        save(id, "openai", displayName, baseUrl, apiKey, "default", "general", enabled, sortOrder);
    }

    public boolean delete(String id) {
        boolean deleted = providers.deleteById(id) > 0;
        if (deleted) invalidateCache();
        return deleted;
    }

    public void invalidateCache() {
        cache.clear();
        cacheTimestamp = 0;
    }

    private void refreshCacheIfNeeded() {
        if (System.currentTimeMillis() - cacheTimestamp < CACHE_TTL_MS) return;
        cache.clear();
        try {
            for (ProviderEntity provider : providers.listEnabled()) {
                try {
                    cache.put(provider.getId().toLowerCase(java.util.Locale.ROOT),
                            new ResolvedProvider(provider.getId(), provider.getBaseUrl(),
                                    crypto.decrypt(provider.getApiKeyCipher())));
                } catch (Exception exception) {
                    log.warn("cannot decrypt key for provider {}: {}", provider.getId(), exception.toString());
                }
            }
        } catch (Exception exception) {
            log.warn("provider cache refresh failed: {}", exception.toString());
        }
        cacheTimestamp = System.currentTimeMillis();
    }
}
