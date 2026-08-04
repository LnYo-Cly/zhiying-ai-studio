package io.github.lnyocly.zhiying.domain.operations.adapter.repository;

public interface FeatureFlagRepository {
    Boolean findOverride(String key);
}
