package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import java.util.List;

public interface AssetFileRepository {
    List<AssetFileEntity> listByAsset(String assetId);
    default AssetFileEntity findById(String assetId, String fileId) {
        return listByAsset(assetId).stream()
                .filter(file -> fileId.equals(file.getId()))
                .findFirst()
                .orElse(null);
    }
    int insert(AssetFileEntity file);
}
