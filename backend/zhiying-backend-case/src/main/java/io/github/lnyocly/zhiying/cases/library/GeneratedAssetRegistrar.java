package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.VideoPosterPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
 *
 * <p>视频资产额外抽首帧写 preview 文件并回填 {@code preview_uri}；抽帧失败只降级为无
 * 缩略图，不阻断登记（启动回填会补）。Agent 发起的生成经 {@link Origin#AGENT} 归 Agent
 * 域（tags + metadata.source），与个人产出的资产可区分。
 */
@Service
public class GeneratedAssetRegistrar {

    private static final Logger log = LoggerFactory.getLogger(GeneratedAssetRegistrar.class);

    /** 生成来源：决定 tags / metadata.source，供资产面板的「个人 / Agent」域区分。 */
    public enum Origin {
        /** Composer/普通生成链路（含成片、音乐任务）。 */
        COMPOSER,
        /** Agent request_generation 工具发起。 */
        AGENT
    }

    private static final String POSTER_FILENAME = "poster.jpg";
    private static final String POSTER_CONTENT_TYPE = "image/jpeg";

    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final StorageService storage;
    private final VideoPosterPort poster;

    /** Test-facing overload：无存储/抽帧依赖，行为与未装 ffmpeg 一致（preview 留空）。 */
    public GeneratedAssetRegistrar(AssetRepository assets, AssetFileRepository files) {
        this(assets, files, null, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public GeneratedAssetRegistrar(AssetRepository assets, AssetFileRepository files,
                                   StorageService storage, VideoPosterPort poster) {
        this.assets = assets;
        this.files = files;
        this.storage = storage;
        this.poster = poster;
    }

    /**
     * @param modality {@code image}, {@code video} or {@code audio}
     * @return the new asset id, or {@code null} when the input is unusable
     */
    public String register(String projectId, String ownerUserId, String modality, String name,
                           StorageService.StoredFile stored) {
        return register(projectId, ownerUserId, modality, name, stored, Origin.COMPOSER);
    }

    /**
     * @param origin 生成来源；{@link Origin#AGENT} 写入 Agent 域标记
     * @return the new asset id, or {@code null} when the input is unusable
     */
    public String register(String projectId, String ownerUserId, String modality, String name,
                           StorageService.StoredFile stored, Origin origin) {
        if (projectId == null || projectId.isBlank() || ownerUserId == null || ownerUserId.isBlank()) {
            return null;
        }
        if (stored == null || stored.storageUri() == null || stored.storageUri().isBlank()) {
            return null;
        }
        Instant now = Instant.now();
        String assetId = "ast_" + UUID.randomUUID();
        StorageService.StoredFile posterFile =
                "video".equals(modality) ? extractPoster(projectId, assetId, stored) : null;
        boolean agent = Origin.AGENT.equals(origin);
        AssetEntity asset = new AssetEntity(
                assetId,
                projectId,
                ownerUserId,
                assetType(modality),
                name == null || name.isBlank() ? defaultName(modality) : name.substring(0, Math.min(120, name.length())),
                "active",
                agent ? "[\"generated\",\"agent\"]" : "[\"generated\"]",
                agent ? "{\"source\":\"agent_generation\"}" : "{\"source\":\"composer_generation\"}",
                stored.storageUri(),
                "image".equals(modality) ? stored.storageUri()
                        : posterFile == null ? null : posterFile.storageUri(),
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
        if (posterFile != null) {
            files.insert(new AssetFileEntity(
                    "asf_" + UUID.randomUUID(),
                    assetId,
                    "preview",
                    posterFile.storageUri(),
                    posterFile.checksumSha256(),
                    posterFile.sizeBytes(),
                    posterFile.originalFilename(),
                    posterFile.contentType(),
                    now
            ));
        }
        return assetId;
    }

    /**
     * 视频首帧：读源视频 → ffmpeg 抽帧 → 同一存储后端写 preview 对象。
     * 抽帧不可用/失败一律降级为无海报——生成结果本身仍是有效资产，{@link VideoPosterBackfill}
     * 会在启动时重试补齐。
     */
    private StorageService.StoredFile extractPoster(String projectId, String assetId,
                                                    StorageService.StoredFile video) {
        if (storage == null || poster == null) {
            return null;
        }
        try {
            if (!poster.available()) {
                return null;
            }
            byte[] frame = poster.extractFirstFrame(storage.read(video.storageUri()).content());
            return storage.store(projectId, assetId, "preview",
                    new StorageService.UploadFile(frame, POSTER_FILENAME, POSTER_CONTENT_TYPE));
        } catch (Exception exception) {
            log.warn("video poster extraction failed, asset keeps null preview: {}", exception.toString());
            return null;
        }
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
