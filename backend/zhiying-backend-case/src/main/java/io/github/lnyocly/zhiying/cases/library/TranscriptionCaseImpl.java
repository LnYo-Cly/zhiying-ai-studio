package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.TranscriptResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.TranscriptSegmentDTO;
import io.github.lnyocly.zhiying.cases.billing.IEntitlementCase;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AsrTranscriptionPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AudioExtractPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetTranscriptRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetTranscriptEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.TranscriptSegment;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/**
 * 资产转写编排（契约 transcription-v1）：owner/share 成员可读、仅 owner 可写；
 * 仅 video/audio 资产可转写；取资产字节 → FFmpeg 抽音轨 → ASR → 落库整份覆盖。
 * 供应商侧失败码（asr_provider_* / provider_schema_invalid）由适配器抛 ServiceProblem 透传。
 */
@Service
public class TranscriptionCaseImpl implements ITranscriptionCase {

    private static final String SCHEMA = "transcript.v1";
    private static final Set<String> TRANSCRIBABLE_TYPES = Set.of("video", "audio");

    private final AssetRepository assets;
    private final AssetTranscriptRepository transcripts;
    private final CurrentUserPort currentUser;
    private final StorageService storage;
    private final AudioExtractPort audioExtract;
    private final AsrTranscriptionPort asr;
    private final AuditLogCaseImpl audit;
    private final IEntitlementCase entitlements;
    private final TransactionTemplate transactions;

    public TranscriptionCaseImpl(
            AssetRepository assets,
            AssetTranscriptRepository transcripts,
            CurrentUserPort currentUser,
            StorageService storage,
            AudioExtractPort audioExtract,
            AsrTranscriptionPort asr,
            AuditLogCaseImpl audit,
            IEntitlementCase entitlements
    ) {
        this(assets, transcripts, currentUser, storage, audioExtract, asr, audit, entitlements, null);
    }

    @Autowired
    public TranscriptionCaseImpl(
            AssetRepository assets,
            AssetTranscriptRepository transcripts,
            CurrentUserPort currentUser,
            StorageService storage,
            AudioExtractPort audioExtract,
            AsrTranscriptionPort asr,
            AuditLogCaseImpl audit,
            IEntitlementCase entitlements,
            PlatformTransactionManager transactionManager
    ) {
        this.assets = assets;
        this.transcripts = transcripts;
        this.currentUser = currentUser;
        this.storage = storage;
        this.audioExtract = audioExtract;
        this.asr = asr;
        this.audit = audit;
        this.entitlements = entitlements;
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    @Override
    public TranscriptResponseDTO transcribe(String assetId) {
        String userId = currentUser.userId();
        // entitlements-v1：粗粒度功能门先行——在资产查找/存储读/FFmpeg/ASR 之前统一拒绝。
        entitlements.requireEntitlement(userId, EntitlementFlag.TRANSCRIPTION_ENABLED);
        AssetEntity asset = requireReadable(assetId, userId);
        requireOwner(asset, userId);
        requireTranscribable(asset);
        requireAudioExtractAvailable();

        // 存储读取、FFmpeg 抽音轨与外部 ASR HTTP 均在事务外执行，避免长耗时 I/O 占死连接池。
        byte[] mediaBytes = storage.read(asset.getStorageUri()).content();
        byte[] audioBytes = extractAudioTrack(mediaBytes);
        AsrTranscriptionPort.AsrResult result = transcribeViaProvider(userId, audioBytes);

        Instant now = Instant.now();
        AssetTranscriptEntity entity = new AssetTranscriptEntity(
                assetId,
                result.model(),
                result.language() == null ? "" : result.language(),
                result.duration(),
                result.segments(),
                now,
                now);
        inTransaction(() -> transcripts.upsert(entity));
        audit.record(userId, "asset.transcribe", assetId, "success");
        return toResponse(entity);
    }

    @Override
    public TranscriptResponseDTO get(String assetId) {
        requireReadable(assetId, currentUser.userId());
        AssetTranscriptEntity transcript = transcripts.findByAsset(assetId);
        if (transcript == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "transcript_not_found", "资产尚无转写", false);
        }
        return toResponse(transcript);
    }

    @Override
    @Transactional
    public void delete(String assetId) {
        String userId = currentUser.userId();
        AssetEntity asset = requireReadable(assetId, userId);
        requireOwner(asset, userId);
        transcripts.deleteByAsset(assetId);
        audit.record(userId, "asset.transcript.delete", assetId, "success");
    }

    /** owner 或项目成员（v_project_access）可见；不可见按 404 处理（与资产读一致）。 */
    private AssetEntity requireReadable(String assetId, String userId) {
        AssetEntity asset = assets.findReadable(assetId, userId);
        if (asset == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "资产不存在或无权访问", false);
        }
        return asset;
    }

    /** 契约：仅 owner 可 POST/DELETE。可见但非 owner → 403（与 project_forbidden 同语义族）。 */
    private void requireOwner(AssetEntity asset, String userId) {
        if (!userId.equals(asset.getOwnerUserId())) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "asset_forbidden", "仅资产所有者可执行此操作", false);
        }
    }

    private void requireTranscribable(AssetEntity asset) {
        if (!TRANSCRIBABLE_TYPES.contains(asset.getType())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_transcribable", "仅视频/音频资产可转写", false);
        }
        if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_transcribable", "资产无源文件可转写", false);
        }
    }

    private void requireAudioExtractAvailable() {
        if (!audioExtract.available()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "asr_provider_unavailable",
                    "ffmpeg 不可用，无法抽取音轨", true);
        }
    }

    private byte[] extractAudioTrack(byte[] mediaBytes) {
        try {
            return audioExtract.extract(mediaBytes);
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_not_transcribable",
                    "音轨抽取失败：" + exception.getMessage(), false);
        }
    }

    private void inTransaction(Runnable action) {
        if (transactions == null) {
            action.run();
            return;
        }
        transactions.executeWithoutResult(status -> action.run());
    }

    private AsrTranscriptionPort.AsrResult transcribeViaProvider(String userId, byte[] audioBytes) {
        try {
            return asr.transcribe(userId, audioBytes);
        } catch (ApiProblem | io.github.lnyocly.zhiying.types.error.ServiceProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "asr_provider_unavailable",
                    "ASR provider 不可用：" + exception.getMessage(), true);
        }
    }

    private TranscriptResponseDTO toResponse(AssetTranscriptEntity transcript) {
        List<TranscriptSegmentDTO> segments = transcript.segments() == null
                ? List.of()
                : transcript.segments().stream().map(this::toResponse).toList();
        return new TranscriptResponseDTO(
                SCHEMA,
                transcript.assetId(),
                transcript.model(),
                transcript.language(),
                transcript.duration(),
                segments,
                transcript.createdAt(),
                transcript.updatedAt());
    }

    private TranscriptSegmentDTO toResponse(TranscriptSegment segment) {
        return new TranscriptSegmentDTO(
                segment.id(), segment.start(), segment.end(), segment.text(), segment.speaker());
    }
}
