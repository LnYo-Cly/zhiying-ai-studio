package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import java.util.List;

public interface AssetFileRepository {
    List<AssetFileEntity> listByAsset(String assetId);
    int insert(AssetFileEntity file);
}
