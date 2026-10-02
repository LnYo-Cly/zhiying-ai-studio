package io.github.lnyocly.zhiying.infrastructure.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetPO;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class AssetRepositoryAdapter implements AssetRepository {

    private final IAssetDao dao;

    public AssetRepositoryAdapter(IAssetDao dao) {
        this.dao = dao;
    }

    @Override
    public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
        return dao.listByProject(projectId, ownerUserId).stream().map(this::toEntity).toList();
    }

    @Override
    public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
        AssetPO asset = dao.findOwned(projectId, assetId, ownerUserId);
        return asset == null ? null : toEntity(asset);
    }

    @Override
    public AssetEntity findOwnedForUpdate(String projectId, String assetId, String ownerUserId) {
        AssetPO asset = dao.lockOwned(projectId, assetId, ownerUserId);
        return asset == null ? null : toEntity(asset);
    }

    @Override
    public AssetEntity findByProject(String projectId, String assetId) {
        AssetPO asset = dao.findByProject(projectId, assetId);
        return asset == null ? null : toEntity(asset);
    }

    @Override
    public AssetEntity findReadable(String assetId, String userId) {
        AssetPO asset = dao.findReadable(assetId, userId);
        return asset == null ? null : toEntity(asset);
    }

    @Override
    public List<AssetEntity> listVideoMissingPreview(int limit) {
        return dao.listVideoMissingPreview(limit).stream().map(this::toEntity).toList();
    }

    @Override
    public int updatePreviewUriIfAbsent(String assetId, String previewUri, Instant updatedAt) {
        return dao.updatePreviewUriIfAbsent(assetId, previewUri, updatedAt);
    }

    @Override
    public int insert(AssetEntity asset) {
        return dao.insert(toPO(asset));
    }

    @Override
    public int updateOwned(AssetEntity asset) {
        return dao.updateOwned(toPO(asset));
    }

    @Override
    public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                               Instant deletedAt, Instant updatedAt) {
        return dao.softDeleteOwned(projectId, assetId, ownerUserId, deletedAt, updatedAt);
    }

    private AssetEntity toEntity(AssetPO po) {
        return new AssetEntity(
                po.getId(), po.getProjectId(), po.getOwnerUserId(), po.getType(), po.getName(),
                po.getStatus(), po.getTags(), po.getMetadata(), po.getStorageUri(), po.getPreviewUri(),
                po.getDeletedAt(), po.getCreatedAt(), po.getUpdatedAt());
    }

    private AssetPO toPO(AssetEntity entity) {
        return new AssetPO(
                entity.getId(), entity.getProjectId(), entity.getOwnerUserId(), entity.getType(), entity.getName(),
                entity.getStatus(), entity.getTags(), entity.getMetadata(), entity.getStorageUri(),
                entity.getPreviewUri(), entity.getDeletedAt(), entity.getCreatedAt(), entity.getUpdatedAt());
    }
}
