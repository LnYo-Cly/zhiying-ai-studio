package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import java.time.Instant;
import java.util.List;

public interface AssetRepository {
    List<AssetEntity> listByProject(String projectId, String ownerUserId);
    AssetEntity findOwned(String projectId, String assetId, String ownerUserId);
    int insert(AssetEntity asset);
    int updateOwned(AssetEntity asset);
    int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt);
}
