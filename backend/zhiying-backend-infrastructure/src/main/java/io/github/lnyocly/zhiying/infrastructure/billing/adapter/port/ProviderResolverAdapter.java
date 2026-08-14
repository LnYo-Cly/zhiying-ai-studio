package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import lombok.RequiredArgsConstructor;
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

    @Override
    public ResolvedProvider resolveFor(String modelId, String modality, String operation,
                                       String credentialPurpose) {
        if (modelId == null || modality == null || operation == null) return null;
        String purpose = credentialPurpose == null || credentialPurpose.isBlank()
                ? modality : credentialPurpose.trim().toLowerCase(java.util.Locale.ROOT);
        ProviderPO provider = providerDao.findRoute(modelId, modality, operation, purpose);
        if (provider == null || !provider.isEnabled()) return null;
        try {
            ResolvedProvider resolved = new ResolvedProvider(
                    provider.getId(),
                    provider.getPlatformCode(),
                    provider.getBaseUrl(),
                    secretCipher.decrypt(provider.getApiKeyCipher()));
            return resolved.usable() ? resolved : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }
}
