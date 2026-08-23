package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.springframework.stereotype.Component;

import io.github.lnyocly.zhiying.types.error.ServiceProblem;

@Component
public class AssetContentReaderAdapter implements AssetContentReader {

    private final AssetRepository assets;
    private final StorageService storage;

    public AssetContentReaderAdapter(AssetRepository assets, StorageService storage) {
        this.assets = assets;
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
}
