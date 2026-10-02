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
    /** 幂等键:(assetId, objectHash, kind)——重试 complete/重复 PUT 不建行。 */
    default AssetFileEntity findByAssetAndHash(String assetId, String objectHash, String kind) {
        return listByAsset(assetId).stream()
                .filter(file -> objectHash.equals(file.getObjectHash()) && kind.equals(file.getKind()))
                .findFirst()
                .orElse(null);
    }
    int insert(AssetFileEntity file);
}
