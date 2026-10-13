package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.AssetFileResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AudioExtractPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class AudioExtractCaseImpl implements IAudioExtractCase {

    private static final long DELIVERY_TTL_SECONDS = 300;

    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final LibraryObjectRepository objects;
    private final CurrentUserPort currentUser;
    private final StorageService storage;
    private final AudioExtractPort audioExtract;
    private final AssetDeliverySigner deliverySigner;
    private final ObjectMapper objectMapper;
    private final FeatureFlagCaseImpl featureFlags;
    private final AuditLogCaseImpl audit;

    public AudioExtractCaseImpl(
            AssetRepository assets,
            AssetFileRepository files,
            LibraryObjectRepository objects,
            CurrentUserPort currentUser,
            StorageService storage,
            AudioExtractPort audioExtract,
            AssetDeliverySigner deliverySigner,
            ObjectMapper objectMapper,
            FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit
    ) {
        this.assets = assets;
        this.files = files;
        this.objects = objects;
        this.currentUser = currentUser;
        this.storage = storage;
        this.audioExtract = audioExtract;
        this.deliverySigner = deliverySigner;
        this.objectMapper = objectMapper;
        this.featureFlags = featureFlags;
        this.audit = audit;
    }

    @Override
    @Transactional
    public AssetResponseDTO extractAudio(String assetId) {
        AssetEntity source = assets.findReadable(assetId, currentUser.userId());
        if (source == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "资产不存在或无权访问", false);
        }
        if (!currentUser.userId().equals(source.getOwnerUserId())) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "asset_forbidden", "仅资产所有者可执行此操作", false);
        }
        if (!"video".equals(source.getType())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable", "仅视频资产可提取音频", false);
        }
        if (source.getStorageUri() == null || source.getStorageUri().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable", "资产无源文件可提取", false);
        }
        if (!featureFlags.enabled(FeatureFlagCaseImpl.ASSET_WRITE)) {
            audit.record(currentUser.userId(), "asset.write", assetId, "denied");
            throw new ApiProblem(HttpStatus.LOCKED, "asset_write_disabled", "资产写入已临时关闭", false);
        }
        byte[] mediaBytes = storage.read(source.getStorageUri()).content();
        if (!audioExtract.available()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "audio_extract_unavailable",
                    "ffmpeg 不可用，无法提取音频", true);
        }
        final byte[] audioBytes;
        try {
            audioBytes = audioExtract.extract(mediaBytes);
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable",
                    "音频提取失败：" + exception.getMessage(), false);
        }
        Instant now = Instant.now();
        String baseName = source.getName() == null || source.getName().isBlank() ? "未命名视频" : source.getName().trim();
        String name = (baseName + " 音轨").length() > 120 ? (baseName + " 音轨").substring(0, 120) : baseName + " 音轨";
        AssetEntity asset = new AssetEntity(
                "ast_" + UUID.randomUUID(),
                source.getProjectId(),
                currentUser.userId(),
                "audio",
                name,
                "active",
                "[\"extract-audio\"]",
                "{}",
                null,
                null,
                null,
                now,
                now);
        assets.insert(asset);
        LibraryObjects.StoredObject saved = LibraryObjects.storeDeduped(
                objects, storage, source.getProjectId(), asset.getId(), "original",
                audioBytes, name + ".wav", "audio/wav");
        AssetFileEntity assetFile = new AssetFileEntity(
                "asf_" + UUID.randomUUID(),
                asset.getId(),
                "original",
                saved.object().getStorageUri(),
                saved.object().getContentHash(),
                saved.object().getSizeBytes(),
                saved.stored().originalFilename(),
                saved.stored().contentType(),
                now);
        assetFile.setObjectHash(saved.object().getContentHash());
        files.insert(assetFile);
        asset.setStorageUri(saved.object().getStorageUri());
        asset.setUpdatedAt(now);
        if (assets.updateOwned(asset) != 1) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "资产不存在或无权访问", false);
        }
        audit.record(currentUser.userId(), "asset.extract-audio", asset.getId(), "success");
        return toResponse(asset, assetFile);
    }

    private AssetResponseDTO toResponse(AssetEntity asset, AssetFileEntity file) {
        long expires = Instant.now().plusSeconds(DELIVERY_TTL_SECONDS).getEpochSecond();
        String signature = deliverySigner.sign(
                asset.getProjectId(), asset.getId(), file.getId(), asset.getOwnerUserId(), expires);
        String deliveryUrl = "/api/v1/projects/" + asset.getProjectId()
                + "/assets/" + asset.getId()
                + "/files/" + file.getId()
                + "/content?expires=" + expires
                + "&signature=" + signature;
        AssetFileResponseDTO fileDto = new AssetFileResponseDTO(
                "asset-file.v2",
                file.getId(),
                file.getAssetId(),
                file.getKind(),
                null,
                deliveryUrl,
                file.getChecksumSha256(),
                file.getSizeBytes(),
                file.getOriginalFilename(),
                file.getContentType(),
                file.getCreatedAt());
        return new AssetResponseDTO(
                "asset.v2",
                asset.getId(),
                asset.getProjectId(),
                asset.getType(),
                asset.getName(),
                asset.getStatus(),
                List.of("extract-audio"),
                null,
                null,
                deliveryUrl,
                objectMapper.createObjectNode(),
                List.of(fileDto),
                asset.getCreatedAt(),
                asset.getUpdatedAt());
    }
}
