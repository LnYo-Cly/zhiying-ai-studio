package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IExternalAccountDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class ExternalAccountRepositoryAdapter implements ExternalAccountRepository {

    private final IExternalAccountDao dao;

    public ExternalAccountRepositoryAdapter(IExternalAccountDao dao) {
        this.dao = dao;
    }

    @Override
    public ExternalAccountEntity findByIssuerAndSubject(String issuer, String subject) {
        return dao.findByIssuerAndSubject(issuer, subject);
    }

    @Override
    public ExternalAccountEntity findByUserIdAndIssuer(String userId, String issuer) {
        return dao.findByUserIdAndIssuer(userId, issuer);
    }

    @Override
    public List<ExternalAccountEntity> findByUserId(String userId) {
        return dao.findByUserId(userId);
    }

    @Override
    public long countByUserIdAndIssuerNot(String userId, String issuer) {
        return dao.countByUserIdAndIssuerNot(userId, issuer);
    }

    @Override
    public long countByProviderId(String providerId) {
        return dao.countByProviderId(providerId);
    }

    @Override
    public int insert(ExternalAccountEntity account) {
        return dao.insert(account);
    }

    @Override
    public int updateObservation(String id, String email, boolean emailVerified, Instant lastLoginAt) {
        return dao.updateObservation(id, email, emailVerified, lastLoginAt);
    }

    @Override
    public int deleteById(String id) {
        return dao.deleteById(id);
    }
}
