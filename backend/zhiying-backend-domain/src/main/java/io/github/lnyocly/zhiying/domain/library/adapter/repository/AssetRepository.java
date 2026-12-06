package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public interface AssetRepository {
    List<AssetEntity> listByProject(String projectId, String ownerUserId);
    AssetEntity findOwned(String projectId, String assetId, String ownerUserId);

    /** Asset by project+id regardless of caller; owner travels with the row (delivery uses it for signing). */
    default AssetEntity findByProject(String projectId, String assetId) {
        return null;
    }

    /** 按项目批量按 id 查询未删除资产，供节点历史等列表场景消除逐资产 N+1 查询。 */
    default Map<String, AssetEntity> findByProjectAndIds(String projectId, Collection<String> assetIds) {
        if (projectId == null || assetIds == null || assetIds.isEmpty()) {
            return Map.of();
        }
        Map<String, AssetEntity> found = new LinkedHashMap<>();
        for (String assetId : assetIds) {
            if (assetId == null || assetId.isBlank() || found.containsKey(assetId)) {
                continue;
            }
            AssetEntity asset = findByProject(projectId, assetId);
            if (asset != null) {
                found.put(assetId, asset);
            }
        }
        return found;
    }

    /**
     * 顶层 /assets/{id} 端点的读校验：owner 或项目成员（v_project_access）可见。
     * 行内带 ownerUserId，写操作由调用方再比 owner。
     */
    default AssetEntity findReadable(String assetId, String userId) {
        return null;
    }

    /**
     * 海报帧回填：预览缺失且带源文件的现存视频资产（后台 worker 无用户域，按创建时间正序）。
     */
    default List<AssetEntity> listVideoMissingPreview(int limit) {
        return List.of();
    }

    /**
     * 仅当 preview_uri 仍为 null 时写入；返回 1 = 本次调用拿到该资产的补帧权
     * （并发/重入下天然幂等）。
     */
    default int updatePreviewUriIfAbsent(String assetId, String previewUri, Instant updatedAt) {
        return 0;
    }

    /**
     * 删除路径的事务内行锁:并发删除同一资产串行化。
     * 无锁实现(测试 fake)直接回退 findOwned。
     */
    default AssetEntity findOwnedForUpdate(String projectId, String assetId, String ownerUserId) {
        return findOwned(projectId, assetId, ownerUserId);
    }

    /**
     * 工程卡封面：每个工程取最近一个已成功的图片类资产（视频只取它的 preview/首帧）。
     * 一次批量查询返回全部工程，避免 recentProjects 里逐工程各发一条 SQL。
     */
    default List<AssetCover> listLatestImageCovers(List<String> projectIds, String ownerUserId) {
        return List.of();
    }

    record AssetCover(String projectId, String assetId, String fileId, String ownerUserId) {
    }

    /**
     * 校验用户是否有权通过项目成员关系读取指定 storageUri（覆盖主文件、预览图与 library_asset_file）。
     * 未覆写的测试替身默认 fail-closed 返回 false。
     */
    default boolean canReadStorageUri(String userId, String storageUri) {
        return false;
    }

    int insert(AssetEntity asset);
    int updateOwned(AssetEntity asset);
    int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt);
}
