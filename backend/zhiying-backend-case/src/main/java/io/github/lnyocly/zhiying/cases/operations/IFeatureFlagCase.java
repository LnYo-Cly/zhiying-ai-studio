package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.FeatureFlagResponseDTO;

import java.util.List;

public interface IFeatureFlagCase {
    boolean enabled(String key);

    List<FeatureFlagResponseDTO> listKnownFlags();

    FeatureFlagResponseDTO upsert(String key, boolean enabled, String updatedBy);
}
