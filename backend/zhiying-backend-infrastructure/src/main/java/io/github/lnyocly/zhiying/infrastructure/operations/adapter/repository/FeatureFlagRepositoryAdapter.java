package io.github.lnyocly.zhiying.infrastructure.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.IFeatureFlagDao;
import org.springframework.stereotype.Repository;

@Repository
public class FeatureFlagRepositoryAdapter implements FeatureFlagRepository {
    private final IFeatureFlagDao dao;

    public FeatureFlagRepositoryAdapter(IFeatureFlagDao dao) {
        this.dao = dao;
    }

    @Override
    public Boolean findOverride(String key) {
        return dao.findEnabled(key);
    }
}
