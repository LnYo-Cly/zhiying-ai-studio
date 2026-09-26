package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.EntitlementPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IUserProviderCredentialDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Database-backed implementation of the billing provider read port.
 * Credential resolution follows the accepted BYOK routing (dec_E8F4D6E169105C16F3EB5013CA):
 * enabled user credential → platform instance credential → env fallback only when the
 * platform row is MISSING. An enabled-but-unusable user credential hard-fails instead of
 * silently billing the platform.
 *
 * entitlements-v1 消费侧门禁：{@code byok_enabled} 未开放时该用户的存量 BYOK 凭据
 * 不参与决议——跳过 overlay 静默回落平台凭据（凭据行保留，flag 回开即恢复消费）。
 */
@Component
@RequiredArgsConstructor
public class ProviderResolverAdapter implements ProviderResolver {

    private static final Logger log = LoggerFactory.getLogger(ProviderResolverAdapter.class);

    private final IProviderDao providerDao;
    private final IUserProviderCredentialDao userCredentialDao;
    private final ProviderSecretCipher secretCipher;
    private final EntitlementPort entitlements;

    /** 轮询计数器（进程内，重启归零；多实例部署时各节点独立轮询） */
    private final AtomicLong rrCounter = new AtomicLong(0);

    @Override
    public ResolvedProvider resolve(String providerId) {
        return lookup(providerId).usableOrNull();
    }

    @Override
    public ResolvedProvider resolve(String providerId, String userId) {
        return lookup(providerId, userId).usableOrNull();
    }

    @Override
    public Lookup lookup(String providerId) {
        return lookup(providerId, null);
    }

    @Override
    public Lookup lookup(String providerId, String userId) {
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
        UserProviderCredentialPO credential = enabledUserCredential(userId, provider.getPlatformCode());
        if (credential != null) {
            ResolvedProvider resolved = tryOverlay(provider, credential);
            return resolved != null ? Lookup.ok(resolved) : Lookup.unusable();
        }
        return platformLookup(provider);
    }

    @Override
    public List<ResolvedProvider> resolveAllFor(String modelId, String modality, String operation,
                                                String credentialPurpose) {
        return resolveAllFor(null, modelId, modality, operation, credentialPurpose);
    }

    @Override
    public List<ResolvedProvider> resolveAllFor(String userId, String modelId, String modality,
                                                String operation, String credentialPurpose) {
        List<ProviderPO> candidates = findRouteCandidates(modelId, modality, operation, credentialPurpose);
        if (candidates.isEmpty()) return List.of();
        List<ResolvedProvider> resolved = new ArrayList<>();
        for (ProviderPO candidate : candidates) {
            if (candidate == null || !candidate.isEnabled()) continue;
            ResolvedProvider rp = resolveChannel(userId, candidate);
            if (rp != null) resolved.add(rp);
        }
        if (resolved.isEmpty()) throw routeUnusable(modelId);
        return resolved;
    }

    @Override
    public ResolvedProvider resolveFor(String modelId, String modality, String operation,
                                       String credentialPurpose) {
        return resolveFor(null, modelId, modality, operation, credentialPurpose);
    }

    @Override
    public ResolvedProvider resolveFor(String userId, String modelId, String modality,
                                       String operation, String credentialPurpose) {
        List<ProviderPO> candidates = findRouteCandidates(modelId, modality, operation, credentialPurpose);
        if (candidates.isEmpty()) return null;
        // 多渠道调度：优先级（priority asc）→ 权重轮询（weight desc, round-robin）
        ProviderPO selected = selectChannel(candidates);
        ResolvedProvider resolved = selected != null && selected.isEnabled()
                ? resolveChannel(userId, selected) : null;
        if (resolved != null) return resolved;
        // 调度命中的渠道凭据不可用时，依次尝试同路由其它启用渠道；全灭则硬失败——
        // DB 路由存在即禁止 env 兜底（dec_E8F4D6E169105C16F3EB5013CA）
        for (ProviderPO candidate : candidates) {
            if (candidate == selected || candidate == null || !candidate.isEnabled()) continue;
            resolved = resolveChannel(userId, candidate);
            if (resolved != null) return resolved;
        }
        throw routeUnusable(modelId);
    }

    private List<ProviderPO> findRouteCandidates(String modelId, String modality, String operation,
                                                 String credentialPurpose) {
        if (modelId == null || modality == null || operation == null) return List.of();
        String purpose = credentialPurpose == null || credentialPurpose.isBlank()
                ? modality : credentialPurpose.trim().toLowerCase(Locale.ROOT);
        List<ProviderPO> candidates = providerDao.findRoutes(modelId, modality, operation, purpose);
        return candidates == null ? List.of() : candidates;
    }

    /** Enabled user credential for (userId, platformCode); disabled rows count as absent. */
    private UserProviderCredentialPO enabledUserCredential(String userId, String platformCode) {
        if (userId == null || userId.isBlank() || platformCode == null || platformCode.isBlank()) {
            return null;
        }
        UserProviderCredentialPO credential = userCredentialDao.find(userId, platformCode);
        if (credential == null || !credential.isEnabled()) {
            return null;
        }
        // 消费侧门禁：旗标关闭时凭据行视为不可消费（不删不停用），调用方走平台凭据兜底。
        if (!entitlements.hasEntitlement(userId, EntitlementFlag.BYOK_ENABLED)) {
            log.info("BYOK overlay skipped: byok_enabled closed for user {} (platform={})", userId, platformCode);
            return null;
        }
        return credential;
    }

    /**
     * Resolve one route channel under the BYOK overlay. An enabled-but-broken user
     * credential hard-fails; an unusable platform credential only removes that channel.
     */
    private ResolvedProvider resolveChannel(String userId, ProviderPO channel) {
        UserProviderCredentialPO credential = enabledUserCredential(userId, channel.getPlatformCode());
        if (credential != null) {
            ResolvedProvider resolved = tryOverlay(channel, credential);
            if (resolved == null) throw unusableUserCredential(channel.getPlatformCode());
            return resolved;
        }
        try {
            ResolvedProvider resolved = resolvePlatform(channel);
            return resolved.usable() ? resolved : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /** Overlay the user credential onto a channel; null when the credential is unusable. */
    private ResolvedProvider tryOverlay(ProviderPO channel, UserProviderCredentialPO credential) {
        try {
            String baseUrl = credential.getBaseUrl() != null && !credential.getBaseUrl().isBlank()
                    ? credential.getBaseUrl() : channel.getBaseUrl();
            ResolvedProvider resolved = new ResolvedProvider(
                    channel.getId(), channel.getPlatformCode(), baseUrl,
                    secretCipher.decrypt(credential.getSecretCiphertext()),
                    channelName(channel), "user:" + credential.getOwnerUserId());
            return resolved.usable() ? resolved : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private Lookup platformLookup(ProviderPO provider) {
        try {
            ResolvedProvider resolved = resolvePlatform(provider);
            return resolved.usable() ? Lookup.ok(resolved) : Lookup.unusable();
        } catch (RuntimeException ignored) {
            return Lookup.unusable();
        }
    }

    private ResolvedProvider resolvePlatform(ProviderPO provider) {
        return new ResolvedProvider(
                provider.getId(), provider.getPlatformCode(), provider.getBaseUrl(),
                secretCipher.decrypt(provider.getApiKeyCipher()),
                channelName(provider));
    }

    private IllegalStateException routeUnusable(String modelId) {
        return new IllegalStateException(
                "provider route for model '" + modelId + "' resolved no usable channel");
    }

    private IllegalStateException unusableUserCredential(String platformCode) {
        return new IllegalStateException(
                "BYOK credential for platform '" + platformCode + "' is enabled but unusable");
    }

    private static String channelName(ProviderPO provider) {
        return provider.getChannelName() != null ? provider.getChannelName() : provider.getId();
    }

    /**
     * 渠道选择：同优先级内按权重加权轮询。
     * 单渠道直接返回；多渠道用 AtomicLong 计数器 + 权重展开。
     */
    private ProviderPO selectChannel(List<ProviderPO> candidates) {
        if (candidates.size() == 1) return candidates.get(0);
        // 权重展开：weight=3 的渠道在轮询池中出现 3 次
        List<ProviderPO> pool = new ArrayList<>();
        for (ProviderPO candidate : candidates) {
            int weight = candidate.getWeight() == null || candidate.getWeight() < 1 ? 1 : candidate.getWeight();
            for (int i = 0; i < weight; i++) pool.add(candidate);
        }
        if (pool.isEmpty()) return candidates.get(0);
        long index = Math.floorMod(rrCounter.getAndIncrement(), pool.size());
        return pool.get((int) index);
    }
}
