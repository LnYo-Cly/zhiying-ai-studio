package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IUserProviderCredentialDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public class UserProviderCredentialRepositoryAdapter implements UserProviderCredentialRepository {

    private final IUserProviderCredentialDao dao;

    public UserProviderCredentialRepositoryAdapter(IUserProviderCredentialDao dao) {
        this.dao = dao;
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

