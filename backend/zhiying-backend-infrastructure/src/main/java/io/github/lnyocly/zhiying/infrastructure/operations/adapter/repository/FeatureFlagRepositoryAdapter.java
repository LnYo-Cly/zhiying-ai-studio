package io.github.lnyocly.zhiying.infrastructure.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.IFeatureFlagDao;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class FeatureFlagRepositoryAdapter implements FeatureFlagRepository {
    private final IFeatureFlagDao dao;

    @Override
    public Boolean findOverride(String key) {
        return dao.findEnabled(key);
    }

    @Override
    public FeatureFlagEntity findByKey(String key) {
        return dao.findByKey(key);
    }

    @Override
    public List<FeatureFlagEntity> listAll() {
        return dao.listAll();
    }

    @Override
    public void upsert(String key, boolean enabled, String updatedBy, Instant now) {
        dao.upsert(key, enabled, updatedBy, now);
    }
}
