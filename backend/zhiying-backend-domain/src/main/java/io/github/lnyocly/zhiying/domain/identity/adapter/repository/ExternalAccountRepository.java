package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;

import java.time.Instant;

public interface ExternalAccountRepository {

    ExternalAccountEntity findByIssuerAndSubject(String issuer, String subject);

    ExternalAccountEntity findByUserIdAndIssuer(String userId, String issuer);

    long countByProviderId(String providerId);

    int insert(ExternalAccountEntity account);

    int updateObservation(String id, String email, boolean emailVerified, Instant lastLoginAt);
}
