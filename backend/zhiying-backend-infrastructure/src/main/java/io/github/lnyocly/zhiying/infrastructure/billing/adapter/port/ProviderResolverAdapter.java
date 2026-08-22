package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import lombok.RequiredArgsConstructor;
import java.util.List;
import org.springframework.stereotype.Component;

/** Database-backed implementation of the billing provider read port. */
@Component
@RequiredArgsConstructor
public class ProviderResolverAdapter implements ProviderResolver {

    private final IProviderDao providerDao;
    private final ProviderSecretCipher secretCipher;

    @Override
    public ResolvedProvider resolve(String providerId) {
        return lookup(providerId).usableOrNull();
    }

    @Override
    public Lookup lookup(String providerId) {
        if (providerId == null || providerId.isBlank()) {
            return Lookup.missing();
        }
        ProviderPO provider = providerDao.findById(providerId);
        if (provider == null) {
            return Lookup.missing();
        }
        if (!provider.isEnabled()) {
            return Lookup.disabled();
        }
        try {
            ResolvedProvider resolved = new ResolvedProvider(
                    provider.getId(),
                    provider.getPlatformCode(),
                    provider.getBaseUrl(),
                    secretCipher.decrypt(provider.getApiKeyCipher()));
            return resolved.usable() ? Lookup.ok(resolved) : Lookup.unusable();
        } catch (RuntimeException ignored) {
            return Lookup.unusable();
        }
    }

    @Override
    public ResolvedProvider resolveFor(String modelId, String modality, String operation) {
        return resolveFor(modelId, modality, operation, modality);
    }

    /** 轮询计数器（进程内，重启归零；多实例部署时各节点独立轮询） */
    private final java.util.concurrent.atomic.AtomicLong rrCounter = new java.util.concurrent.atomic.AtomicLong(0);

    @Override
    public List<ResolvedProvider> resolveAllFor(String modelId, String modality, String operation,
                                                 String credentialPurpose) {
        if (modelId == null || modality == null || operation == null) return List.of();
        String purpose = credentialPurpose == null || credentialPurpose.isBlank()
                ? modality : credentialPurpose.trim().toLowerCase(java.util.Locale.ROOT);
        List<ProviderPO> candidates = providerDao.findRoutes(modelId, modality, operation, purpose);
        if (candidates == null || candidates.isEmpty()) return List.of();
        List<ResolvedProvider> resolved = new java.util.ArrayList<>();
        for (ProviderPO candidate : candidates) {
            if (candidate == null || !candidate.isEnabled()) continue;
            try {
                ResolvedProvider rp = new ResolvedProvider(
                        candidate.getId(), candidate.getPlatformCode(),
                        candidate.getBaseUrl(),
                        secretCipher.decrypt(candidate.getApiKeyCipher()),
                        candidate.getChannelName() != null ? candidate.getChannelName() : candidate.getId());
                if (rp.usable()) resolved.add(rp);
            } catch (RuntimeException ignored) { }
        }
        return resolved;
    }

    @Override
    public ResolvedProvider resolveFor(String modelId, String modality, String operation,
                                       String credentialPurpose) {
        if (modelId == null || modality == null || operation == null) return null;
        String purpose = credentialPurpose == null || credentialPurpose.isBlank()
                ? modality : credentialPurpose.trim().toLowerCase(java.util.Locale.ROOT);
        List<ProviderPO> candidates = providerDao.findRoutes(modelId, modality, operation, purpose);
        if (candidates == null || candidates.isEmpty()) return null;
        // 多渠道调度：优先级（priority asc）→ 权重轮询（weight desc, round-robin）
        ProviderPO selected = selectChannel(candidates);
        if (selected == null || !selected.isEnabled()) return null;
        try {
            ResolvedProvider resolved = new ResolvedProvider(
                    selected.getId(),
                    selected.getPlatformCode(),
                    selected.getBaseUrl(),
                    secretCipher.decrypt(selected.getApiKeyCipher()),
                    selected.getChannelName() != null ? selected.getChannelName() : selected.getId());
            return resolved.usable() ? resolved : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /**
     * 渠道选择：同优先级内按权重加权轮询。
     * 单渠道直接返回；多渠道用 AtomicLong 计数器 + 权重展开。
     */
    private ProviderPO selectChannel(List<ProviderPO> candidates) {
        if (candidates.size() == 1) return candidates.get(0);
        // 权重展开：weight=3 的渠道在轮询池中出现 3 次
        List<ProviderPO> pool = new java.util.ArrayList<>();
        for (ProviderPO candidate : candidates) {
            int weight = candidate.getWeight() == null || candidate.getWeight() < 1 ? 1 : candidate.getWeight();
            for (int i = 0; i < weight; i++) pool.add(candidate);
        }
        if (pool.isEmpty()) return candidates.get(0);
        long index = Math.floorMod(rrCounter.getAndIncrement(), pool.size());
        return pool.get((int) index);
    }
}
