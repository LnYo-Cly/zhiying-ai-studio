package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;

import java.util.List;

public interface OidcProviderRepository {

    List<OidcProviderEntity> findAll();

    List<OidcProviderEntity> findEnabled();

    OidcProviderEntity findById(String id);

    OidcProviderEntity findByCode(String code);

    OidcProviderEntity findEnabledByCode(String code);

    int insert(OidcProviderEntity provider);

    int update(OidcProviderEntity provider);

    int deleteById(String id);
}
