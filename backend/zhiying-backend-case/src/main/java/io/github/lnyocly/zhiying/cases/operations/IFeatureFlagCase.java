package io.github.lnyocly.zhiying.cases.operations;

public interface IFeatureFlagCase {
    boolean enabled(String key);
}
