package io.github.lnyocly.zhiying.domain.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;

import java.time.Instant;
import java.util.List;

public interface FeatureFlagRepository {
    Boolean findOverride(String key);

    FeatureFlagEntity findByKey(String key);

    List<FeatureFlagEntity> listAll();

    void upsert(String key, boolean enabled, String updatedBy, Instant now);
}
