package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import org.springframework.stereotype.Component;

/** Database-backed implementation of the billing provider read port. */
@Component
public class ProviderResolverAdapter implements ProviderResolver {

    private final IProviderDao providerDao;
    private final ProviderSecretCipher secretCipher;

    public ProviderResolverAdapter(IProviderDao providerDao, ProviderSecretCipher secretCipher) {
        this.providerDao = providerDao;
        this.secretCipher = secretCipher;
    }

    @Override
    public ResolvedProvider resolve(String providerId) {
        if (providerId == null || providerId.isBlank()) {
            return null;
        }
        ProviderPO provider = providerDao.findById(providerId);
        if (provider == null || !provider.isEnabled()) {
            return null;
        }
        try {
            return new ResolvedProvider(provider.getId(), provider.getPlatformCode(), provider.getBaseUrl(),
                    secretCipher.decrypt(provider.getApiKeyCipher()));
        } catch (RuntimeException ignored) {
            return null;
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
            return new ResolvedProvider(provider.getId(), provider.getPlatformCode(), provider.getBaseUrl(),
                    secretCipher.decrypt(provider.getApiKeyCipher()));
        } catch (RuntimeException ignored) {
            return null;
        }
    }
}
