package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.EntitlementPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IUserProviderCredentialDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.Set;

@Repository
public class UserProviderCredentialRepositoryAdapter implements UserProviderCredentialRepository {

    private final IUserProviderCredentialDao dao;
    private final EntitlementPort entitlements;

    public UserProviderCredentialRepositoryAdapter(IUserProviderCredentialDao dao,
                                                   EntitlementPort entitlements) {
        this.dao = dao;
        this.entitlements = entitlements;
    }

    @Override
    public List<UserProviderCredential> listByOwner(String ownerUserId) {
        return dao.listByOwner(ownerUserId).stream().map(UserProviderCredentialRepositoryAdapter::toDomain).toList();
    }

    @Override
    public Optional<UserProviderCredential> find(String ownerUserId, String platformCode) {
        return Optional.ofNullable(dao.find(ownerUserId, platformCode)).map(UserProviderCredentialRepositoryAdapter::toDomain);
    }

    @Override
    public List<UserProviderCredential> listEnabledByOwner(String ownerUserId) {
        return dao.listEnabledByOwner(ownerUserId).stream().map(UserProviderCredentialRepositoryAdapter::toDomain).toList();
    }

    /**
     * 消费侧覆盖集：凭据行 enabled ∧ {@code byok_enabled} 开放才计入覆盖。
     * 旗标关闭返回空集——catalogScope 判官方域、积分旁路关闭、call_log owner 记 platform；
     * 凭据行本身保留不删（存储真值见 {@link #listEnabledByOwner}）。
     */
    @Override
    public Set<String> enabledPlatformCodes(String ownerUserId) {
        if (!entitlements.hasEntitlement(ownerUserId, EntitlementFlag.BYOK_ENABLED)) {
            return Set.of();
        }
        return UserProviderCredentialRepository.super.enabledPlatformCodes(ownerUserId);
    }

    /**
     * 常驻覆盖集（含停用行）同样走 entitlement 门禁：旗标关闭返回空集——
     * 目录判官方域、条目不进入「我的模型」，计费/归属回到平台域。
     */
    @Override
    public Set<String> configuredPlatformCodes(String ownerUserId) {
        if (!entitlements.hasEntitlement(ownerUserId, EntitlementFlag.BYOK_ENABLED)) {
            return Set.of();
        }
        return UserProviderCredentialRepository.super.configuredPlatformCodes(ownerUserId);
    }

    @Override
    public UserProviderCredential save(UserProviderCredential credential) {
        UserProviderCredentialPO po = toPo(credential);
        dao.upsert(po);
        UserProviderCredentialPO stored = dao.find(credential.ownerUserId(), credential.platformCode());
        return toDomain(stored == null ? po : stored);
    }

    @Override
    public boolean delete(String ownerUserId, String platformCode) {
        return dao.delete(ownerUserId, platformCode) > 0;
    }

    private static UserProviderCredential toDomain(UserProviderCredentialPO po) {
        return new UserProviderCredential(
                po.getCredentialId(), po.getOwnerUserId(), po.getPlatformCode(),
                po.getBaseUrl(), po.getSecretCiphertext(), po.getSecretLast4(),
                po.isEnabled(), po.getCreatedAt(), po.getUpdatedAt());
    }

    private static UserProviderCredentialPO toPo(UserProviderCredential credential) {
        UserProviderCredentialPO po = new UserProviderCredentialPO();
        po.setCredentialId(credential.credentialId());
        po.setOwnerUserId(credential.ownerUserId());
        po.setPlatformCode(credential.platformCode());
        po.setBaseUrl(credential.baseUrl());
        po.setSecretCiphertext(credential.secretCiphertext());
        po.setSecretLast4(credential.secretLast4());
        po.setEnabled(credential.enabled());
        po.setCreatedAt(credential.createdAt());
        po.setUpdatedAt(credential.updatedAt());
        return po;
    }
}
