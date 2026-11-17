package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;

import java.time.Instant;
import java.util.List;

public interface ExternalAccountRepository {

    ExternalAccountEntity findByIssuerAndSubject(String issuer, String subject);

    ExternalAccountEntity findByUserIdAndIssuer(String userId, String issuer);

    List<ExternalAccountEntity> findByUserId(String userId);

    /** 该用户名下**其它** issuer 的外部身份行数（§4.3 合并第 3 条）。 */
    long countByUserIdAndIssuerNot(String userId, String issuer);

    long countByProviderId(String providerId);

    int insert(ExternalAccountEntity account);

    int updateObservation(String id, String email, boolean emailVerified, Instant lastLoginAt);

    int deleteById(String id);
}
