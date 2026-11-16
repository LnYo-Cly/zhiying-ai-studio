package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IOidcProviderDao;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class OidcProviderRepositoryAdapter implements OidcProviderRepository {

    private final IOidcProviderDao dao;

    public OidcProviderRepositoryAdapter(IOidcProviderDao dao) {
        this.dao = dao;
    }

    @Override
    public List<OidcProviderEntity> findAll() {
        return dao.findAll();
    }

    @Override
    public List<OidcProviderEntity> findEnabled() {
        return dao.findEnabled();
    }

    @Override
    public OidcProviderEntity findById(String id) {
        return dao.findById(id);
    }

    @Override
    public OidcProviderEntity findByCode(String code) {
        return dao.findByCode(code);
    }

    @Override
    public OidcProviderEntity findEnabledByCode(String code) {
        return dao.findEnabledByCode(code);
    }

    @Override
    public int insert(OidcProviderEntity provider) {
        return dao.insert(provider);
    }

    @Override
    public int update(OidcProviderEntity provider) {
        return dao.update(provider);
    }

    @Override
    public int deleteById(String id) {
        return dao.deleteById(id);
    }
}
