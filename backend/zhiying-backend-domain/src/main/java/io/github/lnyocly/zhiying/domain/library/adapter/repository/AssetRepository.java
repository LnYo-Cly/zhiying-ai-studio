package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import java.time.Instant;
import java.util.List;

public interface AssetRepository {
    List<AssetEntity> listByProject(String projectId, String ownerUserId);
    AssetEntity findOwned(String projectId, String assetId, String ownerUserId);

    /** Asset by project+id regardless of caller; owner travels with the row (delivery uses it for signing). */
    default AssetEntity findByProject(String projectId, String assetId) {
        return null;
    }
    int insert(AssetEntity asset);
    int updateOwned(AssetEntity asset);
    int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt);
}
