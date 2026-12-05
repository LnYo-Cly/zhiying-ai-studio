package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public interface AssetFileRepository {
    List<AssetFileEntity> listByAsset(String assetId);

    /** 批量按资产 id 查询文件（保留单资产 created_at 正序），消除列表接口 N+1 查询。 */
    default Map<String, List<AssetFileEntity>> listByAssets(Collection<String> assetIds) {
        if (assetIds == null || assetIds.isEmpty()) {
            return Map.of();
        }
        Map<String, List<AssetFileEntity>> grouped = new LinkedHashMap<>();
        for (String assetId : assetIds) {
            if (assetId == null || assetId.isBlank() || grouped.containsKey(assetId)) {
                continue;
            }
            grouped.put(assetId, listByAsset(assetId));
        }
        return grouped;
    }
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
