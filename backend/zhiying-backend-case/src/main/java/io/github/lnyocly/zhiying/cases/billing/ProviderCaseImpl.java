package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;

@Service
public class ProviderCaseImpl implements IProviderCase {
    private static final Logger log = LoggerFactory.getLogger(ProviderCaseImpl.class);
    static final long CACHE_TTL_MS = 30_000;

    public record ResolvedProvider(String id, String baseUrl, String apiKey) {
        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank() && apiKey != null && !apiKey.isBlank();
        }
    }

    private record CacheSnapshot(Map<String, ResolvedProvider> entries, long loadedAtMs) {
    }

    private static final CacheSnapshot EMPTY_SNAPSHOT = new CacheSnapshot(Map.of(), 0L);

    private final ProviderRepository providers;
    private final ProviderSecretCipher crypto;
    private final LongSupplier clock;
    private final ReentrantLock refreshLock = new ReentrantLock();
    private final AtomicLong invalidationSeq = new AtomicLong(0L);
    private volatile CacheSnapshot snapshot = EMPTY_SNAPSHOT;

    @Autowired
    public ProviderCaseImpl(ProviderRepository providers, ProviderSecretCipher crypto) {
        this(providers, crypto, System::currentTimeMillis);
    }

    ProviderCaseImpl(ProviderRepository providers, ProviderSecretCipher crypto, LongSupplier clock) {
        this.providers = providers;
        this.crypto = crypto;
        this.clock = clock;
    }

    public ResolvedProvider resolve(String providerId) {
        if (providerId == null) return null;
        return refreshSnapshotIfNeeded().entries().get(providerId.toLowerCase(Locale.ROOT));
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
    @Transactional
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
        invalidateCacheAfterCommit();
        log.info("provider instance {} saved (platform={}, enabled={})", id, normalizedPlatform, enabled);
    }

    /** Compatibility overload for existing admin/bootstrap callers. */
    public void save(String id, String displayName, String baseUrl, String apiKey,
                     boolean enabled, int sortOrder) {
        save(id, "openai", displayName, baseUrl, apiKey, "default", "general", enabled, sortOrder);
    }

    public boolean delete(String id) {
        boolean deleted = providers.deleteById(id) > 0;
        if (deleted) invalidateCacheAfterCommit();
        return deleted;
    }

    private void invalidateCacheAfterCommit() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    invalidateCache();
                }
            });
            return;
        }
        invalidateCache();
    }

    public void invalidateCache() {
        invalidationSeq.incrementAndGet();
        snapshot = EMPTY_SNAPSHOT;
    }

    private CacheSnapshot refreshSnapshotIfNeeded() {
        CacheSnapshot current = snapshot;
        if (isFresh(current, clock.getAsLong())) {
            return current;
        }
        refreshLock.lock();
        try {
            current = snapshot;
            if (isFresh(current, clock.getAsLong())) {
                return current;
            }
            for (int attempt = 0; attempt < 2; attempt++) {
                long seqBefore = invalidationSeq.get();
                Map<String, ResolvedProvider> fresh = loadEnabledProviders();
                if (fresh == null) {
                    return snapshot;
                }
                CacheSnapshot next = new CacheSnapshot(Map.copyOf(fresh), clock.getAsLong());
                if (invalidationSeq.get() == seqBefore) {
                    snapshot = next;
                    return next;
                }
            }
            return snapshot;
        } finally {
            refreshLock.unlock();
        }
    }

    private Map<String, ResolvedProvider> loadEnabledProviders() {
        try {
            Map<String, ResolvedProvider> fresh = new HashMap<>();
            for (ProviderEntity provider : providers.listEnabled()) {
                try {
                    fresh.put(provider.getId().toLowerCase(Locale.ROOT),
                            new ResolvedProvider(provider.getId(), provider.getBaseUrl(),
                                    crypto.decrypt(provider.getApiKeyCipher())));
                } catch (Exception exception) {
                    log.warn("cannot decrypt key for provider {}: {}", provider.getId(), exception.toString());
                }
            }
            return fresh;
        } catch (Exception exception) {
            log.warn("provider cache refresh failed: {}", exception.toString());
            return null;
        }
    }

    private static boolean isFresh(CacheSnapshot snap, long nowMs) {
        return snap.loadedAtMs() > 0L && nowMs - snap.loadedAtMs() < CACHE_TTL_MS;
    }
}
