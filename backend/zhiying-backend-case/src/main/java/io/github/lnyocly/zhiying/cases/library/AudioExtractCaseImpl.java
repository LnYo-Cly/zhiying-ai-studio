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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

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
    private final TransactionTemplate transactions;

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
        this(assets, files, objects, currentUser, storage, audioExtract, deliverySigner,
                objectMapper, featureFlags, audit, null);
    }

    @Autowired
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
            AuditLogCaseImpl audit,
            PlatformTransactionManager transactionManager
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
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    @Override
    public AssetResponseDTO extractAudio(String assetId) {
        String userId = currentUser.userId();
        AssetEntity source = assets.findReadable(assetId, userId);
        if (source == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "资产不存在或无权访问", false);
        }
        if (!userId.equals(source.getOwnerUserId())) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "asset_forbidden", "仅资产所有者可执行此操作", false);
        }
        if (!"video".equals(source.getType())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable", "仅视频资产可提取音频", false);
        }
        if (source.getStorageUri() == null || source.getStorageUri().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable", "资产无源文件可提取", false);
        }
        if (!featureFlags.enabled(FeatureFlagCaseImpl.ASSET_WRITE)) {
            audit.record(userId, "asset.write", assetId, "denied");
            throw new ApiProblem(HttpStatus.LOCKED, "asset_write_disabled", "资产写入已临时关闭", false);
        }
        if (!audioExtract.available()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "audio_extract_unavailable",
                    "ffmpeg 不可用，无法提取音频", true);
        }
        // 读取源视频、FFmpeg 抽音轨与写入内容寻址存储均在事务外完成，避免长耗时 I/O 占死连接池。
        byte[] mediaBytes = storage.read(source.getStorageUri()).content();
        final byte[] audioBytes;
        try {
            audioBytes = audioExtract.extract(mediaBytes);
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_extractable",
                    "音频提取失败：" + exception.getMessage(), false);
        }
        String baseName = source.getName() == null || source.getName().isBlank() ? "未命名视频" : source.getName().trim();
        String name = (baseName + " 音轨").length() > 120 ? (baseName + " 音轨").substring(0, 120) : baseName + " 音轨";
        String newAssetId = "ast_" + UUID.randomUUID();
        LibraryObjects.StoredObject saved = LibraryObjects.storeDeduped(
                objects, storage, source.getProjectId(), newAssetId, "original",
                audioBytes, name + ".wav", "audio/wav");

        Instant now = Instant.now();
        AssetEntity asset = new AssetEntity(
                newAssetId,
                source.getProjectId(),
                userId,
                "audio",
                name,
                "active",
                "[\"extract-audio\"]",
                "{}",
                saved.object().getStorageUri(),
                null,
                null,
                now,
                now);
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
        inTransaction(() -> {
            assets.insert(asset);
            files.insert(assetFile);
        });
        audit.record(userId, "asset.extract-audio", asset.getId(), "success");
        return toResponse(asset, assetFile);
    }

    private void inTransaction(Runnable action) {
        if (transactions == null) {
            action.run();
            return;
        }
        transactions.executeWithoutResult(status -> action.run());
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
