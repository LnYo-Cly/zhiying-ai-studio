package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import org.springframework.stereotype.Component;

import io.github.lnyocly.zhiying.types.error.ServiceProblem;

@Component
public class AssetContentReaderAdapter implements AssetContentReader {

    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final LibraryObjectRepository objects;
    private final StorageService storage;

    public AssetContentReaderAdapter(AssetRepository assets, AssetFileRepository files,
                                     LibraryObjectRepository objects, StorageService storage) {
        this.assets = assets;
        this.files = files;
        this.objects = objects;
        this.storage = storage;
    }

    @Override
    public StorageService.StoredContent read(String projectId, String assetId) {
        AssetEntity asset = assets.findByProject(projectId, assetId);
        if (asset == null || asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            throw new ServiceProblem(404, "asset_not_found", "源图资产不存在", false);
        }
        return storage.read(asset.getStorageUri());
    }

    @Override
    public String presignGetUrl(String projectId, String assetId, java.time.Duration ttl) {
        AssetEntity asset = assets.findByProject(projectId, assetId);
        if (asset == null || asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            return null;
        }
        return storage.presignGetUrl(asset.getStorageUri(), ttl);
    }

    /** 归属校验（project 成员 + 未软删）后再解析内容寻址哈希；客户端提交的哈希一律不采信。 */
    @Override
    public String ownedContentHash(String projectId, String ownerUserId, String assetId, String assetFileId) {
        if (projectId == null || ownerUserId == null || assetId == null || assetId.isBlank()) {
            return null;
        }
        if (assets.findOwned(projectId, assetId, ownerUserId) == null) {
            return null;
        }
        if (assetFileId != null && !assetFileId.isBlank()) {
            AssetFileEntity file = files.findById(assetId, assetFileId);
            return file == null ? null : file.getObjectHash();
        }
        for (AssetFileEntity file : files.listByAsset(assetId)) {
            if (file.getObjectHash() != null && !file.getObjectHash().isBlank()) {
                return file.getObjectHash();
            }
        }
        return null;
    }

    @Override
    public StorageService.StoredFile availableStoredFile(String contentHash) {
        if (contentHash == null || contentHash.isBlank()) {
            return null;
        }
        LibraryObjectEntity object = objects.findByHash(contentHash);
        if (object == null || !LibraryObjectEntity.STATUS_READY.equals(object.getStatus())) {
            return null;
        }
        return new StorageService.StoredFile(object.getStorageUri(), object.getContentHash(),
                object.getSizeBytes(), null, object.getContentType());
    }
}
