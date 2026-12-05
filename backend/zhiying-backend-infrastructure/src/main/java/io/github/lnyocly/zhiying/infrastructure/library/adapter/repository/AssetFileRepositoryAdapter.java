package io.github.lnyocly.zhiying.infrastructure.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetFileDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetFilePO;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Repository
public class AssetFileRepositoryAdapter implements AssetFileRepository {

    private final IAssetFileDao dao;

    public AssetFileRepositoryAdapter(IAssetFileDao dao) {
        this.dao = dao;
    }

    @Override
    public List<AssetFileEntity> listByAsset(String assetId) {
        return dao.listByAsset(assetId).stream().map(this::toEntity).toList();
    }

    @Override
    public Map<String, List<AssetFileEntity>> listByAssets(Collection<String> assetIds) {
        if (assetIds == null || assetIds.isEmpty()) {
            return Map.of();
        }
        List<String> distinctIds = assetIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return Map.of();
        }
        Map<String, List<AssetFileEntity>> grouped = new LinkedHashMap<>();
        for (AssetFilePO po : dao.listByAssets(distinctIds)) {
            grouped.computeIfAbsent(po.getAssetId(), ignored -> new ArrayList<>()).add(toEntity(po));
        }
        return grouped;
    }

    @Override
    public AssetFileEntity findById(String assetId, String fileId) {
        AssetFilePO file = dao.findById(assetId, fileId);
        return file == null ? null : toEntity(file);
    }

    @Override
    public int insert(AssetFileEntity file) {
        return dao.insert(toPO(file));
    }

    private AssetFileEntity toEntity(AssetFilePO po) {
        AssetFileEntity entity = new AssetFileEntity(
                po.getId(), po.getAssetId(), po.getKind(), po.getStorageUri(), po.getChecksumSha256(),
                po.getSizeBytes(), po.getOriginalFilename(), po.getContentType(), po.getCreatedAt());
        entity.setObjectHash(po.getObjectHash());
        return entity;
    }

    private AssetFilePO toPO(AssetFileEntity entity) {
        AssetFilePO po = new AssetFilePO(
                entity.getId(), entity.getAssetId(), entity.getKind(), entity.getStorageUri(),
                entity.getChecksumSha256(), entity.getSizeBytes(), entity.getOriginalFilename(),
                entity.getContentType(), entity.getCreatedAt());
        po.setObjectHash(entity.getObjectHash());
        return po;
    }
}
