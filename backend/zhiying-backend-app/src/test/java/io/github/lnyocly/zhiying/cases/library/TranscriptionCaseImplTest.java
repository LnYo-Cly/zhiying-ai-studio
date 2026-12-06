package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.billing.dto.EntitlementsResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.TranscriptResponseDTO;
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
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 转写编排：读=owner/share 成员、写=仅 owner；类型闸与契约错误码路径。 */
class TranscriptionCaseImplTest {

    private final InMemoryAssets assets = new InMemoryAssets();
    private final InMemoryTranscripts transcripts = new InMemoryTranscripts();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAudioExtract audioExtract = new FakeAudioExtract();
    private final FakeAsr asr = new FakeAsr();
    private final FakeEntitlements entitlements = new FakeEntitlements();
    private TranscriptionCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        service = new TranscriptionCaseImpl(assets, transcripts, currentUser, storage,
                audioExtract, asr, audit(), entitlements);
        assets.insert(asset("ast_video", "usr_owner", "video", "storage://media/v1"));
    }

    @Test
    void ownerTranscribesVideoAndOverwritesTranscript() {
        TranscriptResponseDTO response = service.transcribe("ast_video");

        assertEquals("transcript.v1", response.schemaVersion());
        assertEquals("ast_video", response.assetId());
        assertEquals("model-x", response.model());
        assertEquals("zh", response.language());
        assertEquals(7.68, response.duration());
        assertEquals(1, response.segments().size());
        assertEquals("1", response.segments().get(0).speaker());
        assertEquals("usr_owner", asr.lastUserId); // BYOK 解析维度随调用透传
        assertNotNull(transcripts.byId.get("ast_video"));

        // 重复转写 = 整份覆盖
        asr.nextSegments = List.of(new TranscriptSegment("9", 0.0, 1.0, "第二版", null));
        TranscriptResponseDTO again = service.transcribe("ast_video");
        assertEquals(1, again.segments().size());
        assertEquals("第二版", again.segments().get(0).text());
    }

    @Test
    void transcribeDeniedWhenTranscriptionFlagOff() {
        // entitlements-v1：旗标未开放 → 403 entitlement_denied，先于资产/存储/ASR 路径。
        entitlements.allowed = false;
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.transcribe("ast_video"));
        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals(IEntitlementCase.ENTITLEMENT_DENIED, problem.code());
        // 读/删门面不受此旗标门控
        transcripts.byId.put("ast_video", transcript("ast_video"));
        assertEquals("ast_video", service.get("ast_video").assetId());
    }

    @Test
    void shareMemberReadsButCannotWrite() {
        assets.memberProjects.add("prj_1");
        currentUser.userId = "usr_member";

        ApiProblem write = assertThrows(ApiProblem.class, () -> service.transcribe("ast_video"));
        assertEquals(HttpStatus.FORBIDDEN, write.status());
        assertEquals("asset_forbidden", write.code());

        transcripts.byId.put("ast_video", transcript("ast_video"));
        assertEquals("ast_video", service.get("ast_video").assetId());

        ApiProblem delete = assertThrows(ApiProblem.class, () -> service.delete("ast_video"));
        assertEquals("asset_forbidden", delete.code());
    }

    @Test
    void outsiderGetsAssetNotFound() {
        currentUser.userId = "usr_outsider";
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.get("ast_video"));
        assertEquals("asset_not_found", problem.code());
        assertThrows(ApiProblem.class, () -> service.transcribe("ast_video"));
    }

    @Test
    void nonMediaAssetIsNotTranscribable() {
        assets.insert(asset("ast_image", "usr_owner", "reference_image", "storage://media/i1"));
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.transcribe("ast_image"));
        assertEquals(HttpStatus.BAD_REQUEST, problem.status());
        assertEquals("asset_not_transcribable", problem.code());
    }

    @Test
    void assetWithoutSourceFileIsNotTranscribable() {
        assets.insert(asset("ast_nofile", "usr_owner", "video", null));
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.transcribe("ast_nofile"));
        assertEquals("asset_not_transcribable", problem.code());
    }

    @Test
    void missingTranscriptIsNotFound() {
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.get("ast_video"));
        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("transcript_not_found", problem.code());
    }

    @Test
    void ffmpegFailureMapsToNotTranscribableAndUnavailable() {
        audioExtract.available = false;
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.transcribe("ast_video"));
        assertEquals("asr_provider_unavailable", problem.code());
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, problem.status());
        assertEquals(0, storage.readCalls);

        audioExtract.available = true;
        audioExtract.failure = new IllegalStateException("ffmpeg audio extraction failed (exit=1): no audio stream");
        problem = assertThrows(ApiProblem.class, () -> service.transcribe("ast_video"));
        assertEquals("asset_not_transcribable", problem.code());
        assertEquals(1, storage.readCalls);
    }

    @Test
    void transcribeRunsStorageFfmpegAndAsrOutsideTransaction() throws Exception {
        RecordingTransactionManager tx = new RecordingTransactionManager();
        boolean[] txDuringRead = { true };
        boolean[] txDuringExtract = { true };
        boolean[] txDuringAsr = { true };
        boolean[] txDuringUpsert = { false };
        storage.onRead = () -> txDuringRead[0] = tx.isActive();
        audioExtract.onExtract = () -> txDuringExtract[0] = tx.isActive();
        asr.onTranscribe = () -> txDuringAsr[0] = tx.isActive();
        transcripts.onUpsert = () -> txDuringUpsert[0] = tx.isActive();
        TranscriptionCaseImpl txService = new TranscriptionCaseImpl(
                assets, transcripts, currentUser, storage, audioExtract, asr, audit(), entitlements, tx);

        txService.transcribe("ast_video");

        assertEquals(false, TranscriptionCaseImpl.class
                .getMethod("transcribe", String.class)
                .isAnnotationPresent(org.springframework.transaction.annotation.Transactional.class));
        assertEquals(false, txDuringRead[0]);
        assertEquals(false, txDuringExtract[0]);
        assertEquals(false, txDuringAsr[0]);
        assertEquals(true, txDuringUpsert[0]);
        assertEquals(1, tx.commits());
    }

    @Test
    void providerProblemPropagatesUnchanged() {
        asr.failure = new ServiceProblem(502, "asr_provider_rejected", "model not supported", false);
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> service.transcribe("ast_video"));
        assertEquals("asr_provider_rejected", problem.code());
        assertEquals("model not supported", problem.getMessage());
    }

    @Test
    void ownerDeletesTranscript() {
        transcripts.byId.put("ast_video", transcript("ast_video"));
        service.delete("ast_video");
        assertNull(transcripts.byId.get("ast_video"));
        assertThrows(ApiProblem.class, () -> service.get("ast_video"));
    }

    private static AssetEntity asset(String id, String owner, String type, String storageUri) {
        Instant now = Instant.now();
        return new AssetEntity(id, "prj_1", owner, type, "素材", "active", "[]", "{}",
                storageUri, null, null, now, now);
    }

    private static AssetTranscriptEntity transcript(String assetId) {
        Instant now = Instant.now();
        return new AssetTranscriptEntity(assetId, "model-x", "zh", 7.68,
                List.of(new TranscriptSegment("0", 0.08, 6.8, "欢迎来到知影。", "1")), now, now);
    }

    private AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            @Override
            public void insert(AuditLogEntity log) { }
            @Override
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) { return List.of(); }
            @Override
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, new ObjectMapper(), new SimpleMeterRegistry(), () -> null);
    }

    private static final class InMemoryAssets implements AssetRepository {
        private final Map<String, AssetEntity> byId = new HashMap<>();
        /** 当前用户是成员的项目集合（模拟 v_project_access 的 member 分支）。 */
        private final Set<String> memberProjects = new HashSet<>();

        @Override
        public AssetEntity findReadable(String assetId, String userId) {
            AssetEntity asset = byId.get(assetId);
            if (asset == null || asset.getDeletedAt() != null) {
                return null;
            }
            boolean visible = userId.equals(asset.getOwnerUserId()) || memberProjects.contains(asset.getProjectId());
            return visible ? asset : null;
        }

        @Override
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
            return List.of();
        }

        @Override
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
            AssetEntity asset = byId.get(assetId);
            return asset != null && projectId.equals(asset.getProjectId())
                    && ownerUserId.equals(asset.getOwnerUserId()) ? asset : null;
        }

        @Override
        public int insert(AssetEntity asset) {
            byId.put(asset.getId(), asset);
            return 1;
        }

        @Override
        public int updateOwned(AssetEntity asset) {
            byId.put(asset.getId(), asset);
            return 1;
        }

        @Override
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            return 0;
        }
    }

    private static final class InMemoryTranscripts implements AssetTranscriptRepository {
        private final Map<String, AssetTranscriptEntity> byId = new HashMap<>();
        private Runnable onUpsert;

        @Override
        public AssetTranscriptEntity findByAsset(String assetId) {
            return byId.get(assetId);
        }

        @Override
        public void upsert(AssetTranscriptEntity transcript) {
            if (onUpsert != null) {
                onUpsert.run();
            }
            byId.put(transcript.assetId(), transcript);
        }

        @Override
        public int deleteByAsset(String assetId) {
            return byId.remove(assetId) == null ? 0 : 1;
        }
    }

    private static final class FakeCurrentUser implements CurrentUserPort {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private static final class FakeStorage implements StorageService {
        private int readCalls;
        private Runnable onRead;

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredContent read(String storageUri) {
            readCalls++;
            if (onRead != null) {
                onRead.run();
            }
            return new StoredContent("media-bytes".getBytes(), "video/mp4");
        }

        @Override
        public void delete(String storageUri) {
        }
    }

    private static final class FakeAudioExtract implements AudioExtractPort {
        private boolean available = true;
        private RuntimeException failure;
        private Runnable onExtract;

        @Override
        public boolean available() {
            return available;
        }

        @Override
        public byte[] extract(byte[] mediaBytes) {
            if (onExtract != null) {
                onExtract.run();
            }
            if (failure != null) {
                throw failure;
            }
            return "audio-bytes".getBytes();
        }
    }

    private static final class FakeEntitlements implements IEntitlementCase {
        private boolean allowed = true;

        @Override
        public EntitlementsResponseDTO resolveEntitlements() {
            return new EntitlementsResponseDTO(Map.of());
        }

        @Override
        public Map<String, Boolean> resolveEntitlements(String userId) {
            return Map.of();
        }

        @Override
        public void requireEntitlement(String userId, EntitlementFlag flag) {
            if (!allowed) {
                throw new ApiProblem(HttpStatus.FORBIDDEN, ENTITLEMENT_DENIED, "denied", false);
            }
        }
    }

    private static final class FakeAsr implements AsrTranscriptionPort {
        private RuntimeException failure;
        private String lastUserId;
        private Runnable onTranscribe;
        private List<TranscriptSegment> nextSegments =
                List.of(new TranscriptSegment("0", 0.08, 6.8, "欢迎来到知影。", "1"));

        @Override
        public boolean isConfigured() {
            return true;
        }

        @Override
        public AsrResult transcribe(String userId, byte[] audioBytes) {
            this.lastUserId = userId;
            if (onTranscribe != null) {
                onTranscribe.run();
            }
            if (failure != null) {
                throw failure;
            }
            return new AsrResult("model-x", 7.68, "zh", nextSegments);
        }
    }
}
