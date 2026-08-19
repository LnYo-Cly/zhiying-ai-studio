package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;

/**
 * Registers already-stored generated media as owned project assets.
 *
 * <p>Unlike {@link AssetCaseImpl}, the owner is passed explicitly: generation finishes in a
 * background worker where no request-scoped user exists. The bytes are already in storage,
 * so this only writes the asset + file rows that make the result addressable by
 * {@code assetId} (which is what the canvas hydrates from).
 */
@Service
public class GeneratedAssetRegistrar {

    private final AssetRepository assets;
    private final AssetFileRepository files;

    public GeneratedAssetRegistrar(AssetRepository assets, AssetFileRepository files) {
        this.assets = assets;
        this.files = files;
    }

    /**
     * @param modality {@code image}, {@code video} or {@code audio}
     * @return the new asset id, or {@code null} when the input is unusable
     */
    public String register(String projectId, String ownerUserId, String modality, String name,
                           StorageService.StoredFile stored) {
        if (projectId == null || projectId.isBlank() || ownerUserId == null || ownerUserId.isBlank()) {
            return null;
        }
        if (stored == null || stored.storageUri() == null || stored.storageUri().isBlank()) {
            return null;
        }
        Instant now = Instant.now();
        String assetId = "ast_" + UUID.randomUUID();
        AssetEntity asset = new AssetEntity(
                assetId,
                projectId,
                ownerUserId,
                assetType(modality),
                name == null || name.isBlank() ? defaultName(modality) : name.substring(0, Math.min(120, name.length())),
                "active",
                "[\"generated\"]",
                "{\"source\":\"composer_generation\"}",
                stored.storageUri(),
                "image".equals(modality) ? stored.storageUri() : null,
                null,
                now,
                now
        );
        assets.insert(asset);
        files.insert(new AssetFileEntity(
                "asf_" + UUID.randomUUID(),
                assetId,
                "original",
                stored.storageUri(),
                stored.checksumSha256(),
                stored.sizeBytes(),
                stored.originalFilename(),
                stored.contentType(),
                now
        ));
        return assetId;
    }

    private static String assetType(String modality) {
        if ("image".equals(modality)) return "reference_image";
        if ("video".equals(modality)) return "video";
        if ("audio".equals(modality)) return "audio";
        return "other";
    }

    private static String defaultName(String modality) {
        if ("image".equals(modality)) return "生成图片";
        if ("video".equals(modality)) return "生成视频";
        if ("audio".equals(modality)) return "生成音频";
        return "生成素材";
    }
}
