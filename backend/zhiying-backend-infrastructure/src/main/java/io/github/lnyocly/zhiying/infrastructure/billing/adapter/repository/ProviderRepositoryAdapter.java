package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class ProviderRepositoryAdapter implements ProviderRepository {
    private final IProviderDao dao;
    public ProviderRepositoryAdapter(IProviderDao dao) { this.dao = dao; }
    public List<ProviderEntity> listEnabled() { return dao.listEnabled().stream().map(ProviderRepositoryAdapter::toEntity).toList(); }
    public List<ProviderEntity> listAll() { return dao.listAll().stream().map(ProviderRepositoryAdapter::toEntity).toList(); }
    public ProviderEntity findById(String id) { return toEntity(dao.findById(id)); }
    public int upsert(String id, String displayName, String baseUrl, String apiKeyCipher, boolean enabled, int sortOrder, Instant now) {
        return dao.upsert(id, displayName, baseUrl, apiKeyCipher, enabled, sortOrder, now);
    }
    public int deleteById(String id) { return dao.deleteById(id); }
    private static ProviderEntity toEntity(ProviderPO po) {
        if (po == null) return null;
        ProviderEntity entity = new ProviderEntity();
        entity.setId(po.getId()); entity.setDisplayName(po.getDisplayName()); entity.setBaseUrl(po.getBaseUrl());
        entity.setApiKeyCipher(po.getApiKeyCipher()); entity.setEnabled(po.isEnabled()); entity.setSortOrder(po.getSortOrder());
        entity.setCreatedAt(po.getCreatedAt()); entity.setUpdatedAt(po.getUpdatedAt());
        return entity;
    }
}
