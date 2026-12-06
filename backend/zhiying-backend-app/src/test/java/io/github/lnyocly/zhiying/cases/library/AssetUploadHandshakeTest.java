package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.CompleteUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.CreateAssetRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** W3b 五步上传握手:initiate 判重短路、complete 幂等置 ready + 元数据、未就绪 409、未授权拒绝。 */
class AssetUploadHandshakeTest {

    private final Map<String, ProjectEntity> projectRows = new HashMap<>();
    private final Map<String, AssetEntity> assetRows = new HashMap<>();
    private final Map<String, AssetFileEntity> fileRows = new HashMap<>();
    private final FakeStorage storage = new FakeStorage();
    private FakeLibraryObjects objects;
    private AssetCaseImpl service;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ProjectRepository projects = new ProjectRepository() {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public ProjectEntity findOwned(String id, String ownerUserId) { return projectRows.get(id); }
        public String findRole(String projectId, String userId) {
            return projectRows.containsKey(projectId) && "usr_owner".equals(userId) ? ROLE_OWNER : null;
        }
        public int insert(ProjectEntity project) { projectRows.put(project.getId(), project); return 1; }
        public int updateOwned(ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant d, Instant u) { return 1; }
    };

    private CurrentUserPort currentUser = () -> "usr_owner";

    @BeforeEach
    void setUp() {
        objects = new FakeLibraryObjects(this::liveReferences);
        service = build(currentUser);
        projectRows.put("prj_1", new ProjectEntity("prj_1", "usr_owner", "p", null, "active", null,
                Instant.now(), Instant.now()));
    }

    private AssetCaseImpl build(CurrentUserPort user) {
        return new AssetCaseImpl(projects, assets(), files(), objects, user, storage,
                new FakeSigner(), objectMapper, featureFlags(), audit(),
                new ProjectAccessGuard(projects, user));
    }

    private AssetRepository assets() {
        return new AssetRepository() {
            public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
                return assetRows.values().stream()
                        .filter(a -> projectId.equals(a.getProjectId()) && a.getDeletedAt() == null)
                        .sorted(Comparator.comparing(AssetEntity::getUpdatedAt).reversed())
                        .toList();
            }
            public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
                AssetEntity a = assetRows.get(assetId);
                return a != null && a.getDeletedAt() == null ? a : null;
            }
            public int insert(AssetEntity asset) { assetRows.put(asset.getId(), asset); return 1; }
            public int updateOwned(AssetEntity asset) { assetRows.put(asset.getId(), asset); return 1; }
            public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                       Instant d, Instant u) { return 1; }
        };
    }

    private AssetFileRepository files() {
        return new AssetFileRepository() {
            public List<AssetFileEntity> listByAsset(String assetId) {
                return fileRows.values().stream()
                        .filter(f -> assetId.equals(f.getAssetId()))
                        .sorted(Comparator.comparing(AssetFileEntity::getCreatedAt))
                        .toList();
            }
            public int insert(AssetFileEntity file) { fileRows.put(file.getId(), file); return 1; }
        };
    }

    private long liveReferences(String contentHash) {
        return fileRows.values().stream()
                .filter(f -> contentHash.equals(f.getObjectHash()))
                .map(AssetFileEntity::getAssetId)
                .distinct()
                .filter(id -> {
                    AssetEntity a = assetRows.get(id);
                    return a != null && a.getDeletedAt() == null;
                })
                .count();
    }

    private AssetResponseDTO newAsset() {
        return service.create("prj_1", new CreateAssetRequestDTO("video", "片段", List.of(), null, null));
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    @Test
    void initiateHitReadyObjectShortCircuitsUpload() throws Exception {
        byte[] bytes = "already-there".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://obj", 13, "video/mp4", "ready", Instant.now()));

        AssetResponseDTO asset = newAsset();
        InitiateUploadResponseDTO resp = service.initiateUpload("prj_1", asset.assetId(),
                new InitiateUploadRequestDTO(hash, "clip.mp4", "video/mp4", 13L, "original"));

        // 秒传:无需 PUT/complete,引用行已建,零物理写。
        assertEquals("ready", resp.status());
        assertNotNull(resp.fileId());
        assertNotNull(resp.deliveryUrl());
        assertEquals(0, storage.storeCalls);
        assertEquals(1, fileRows.size());
        assertEquals(hash, fileRows.values().iterator().next().getObjectHash());
    }

    @Test
    void initiateDoesNotShortCircuitWhenReadyObjectIsMissingOnStorage() throws Exception {
        byte[] bytes = "row-ready-object-gone".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://gone", 21, "image/png", "ready", Instant.now()));
        storage.missing.add("storage://gone");

        AssetResponseDTO asset = newAsset();
        InitiateUploadResponseDTO resp = service.initiateUpload("prj_1", asset.assetId(),
                new InitiateUploadRequestDTO(hash, "n.png", "image/png", (long) bytes.length, "original"));

        // 行说 ready 但物理对象已不在:不得秒传,必须让客户端真的上传字节。
        assertEquals("upload_required", resp.status());
        assertEquals(0, fileRows.size());
    }

    @Test
    void completeRejectsWhenReadyObjectIsMissingOnStorage() throws Exception {
        byte[] bytes = "row-ready-object-gone-complete".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://gone", 29, "image/png", "ready", Instant.now()));
        storage.missing.add("storage://gone");

        AssetResponseDTO asset = newAsset();
        ApiProblem conflict = assertThrows(ApiProblem.class, () -> service.completeUpload(
                "prj_1", asset.assetId(), new CompleteUploadRequestDTO(hash, "original", "n.png", null)));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
    }

    @Test
    void fullHandshakePersistsClientMetadataAndIsIdempotent() throws Exception {
        AssetResponseDTO asset = newAsset();
        byte[] bytes = "video-bytes".getBytes();
        String hash = sha256(bytes);

        // ② initiate 未命中。
        InitiateUploadResponseDTO init = service.initiateUpload("prj_1", asset.assetId(),
                new InitiateUploadRequestDTO(hash, "clip.mp4", "video/mp4", (long) bytes.length, "original"));
        assertEquals("upload_required", init.status());

        // ④ 未传字节先 complete → 409。
        ApiProblem conflict = assertThrows(ApiProblem.class, () -> service.completeUpload(
                "prj_1", asset.assetId(), new CompleteUploadRequestDTO(hash, "original", "clip.mp4", null)));
        assertEquals(HttpStatus.CONFLICT, conflict.status());

        // ③ PUT 字节。
        service.upload("prj_1", asset.assetId(), "original",
                new MockMultipartFile("f", "clip.mp4", "video/mp4", bytes));

        // ④ complete 持久化客户端元数据。
        var first = service.completeUpload("prj_1", asset.assetId(), new CompleteUploadRequestDTO(
                hash, "original", "clip.mp4",
                new CompleteUploadRequestDTO.MediaMetadata(12.34, 1920, 1080)));
        assertNotNull(first.deliveryUrl());
        JsonNode meta = objectMapper.readTree(assetRows.get(asset.assetId()).getMetadata());
        assertEquals(12.34, meta.path("media").path("durationSeconds").asDouble());
        assertEquals(1920, meta.path("media").path("widthPx").asInt());
        assertEquals(1080, meta.path("media").path("heightPx").asInt());

        // ⑤ 幂等:重复 complete 同 hash/kind 返回同一 fileId,不建行。
        var again = service.completeUpload("prj_1", asset.assetId(), new CompleteUploadRequestDTO(
                hash, "original", "clip.mp4", null));
        assertEquals(first.fileId(), again.fileId());
        assertEquals(1, fileRows.size());
    }

    @Test
    void retriedPutDoesNotDuplicateFileRow() throws Exception {
        AssetResponseDTO asset = newAsset();
        byte[] bytes = "same-bytes".getBytes();

        var a = service.upload("prj_1", asset.assetId(), "original",
                new MockMultipartFile("f", "a.mp4", "video/mp4", bytes));
        var b = service.upload("prj_1", asset.assetId(), "original",
                new MockMultipartFile("f", "a.mp4", "video/mp4", bytes));

        // 中断重试 PUT:(asset,hash,kind) 幂等键命中,只写一次物理、一行引用。
        assertEquals(a.fileId(), b.fileId());
        assertEquals(1, storage.storeCalls);
        assertEquals(1, fileRows.size());
    }

    @Test
    void handshakeRejectsCallerWithoutProjectAccess() throws Exception {
        AssetResponseDTO asset = newAsset();
        CurrentUserPort stranger = () -> "usr_other";
        AssetCaseImpl strangerService = build(stranger);
        ApiProblem denied = assertThrows(ApiProblem.class, () -> strangerService.initiateUpload(
                "prj_1", asset.assetId(),
                new InitiateUploadRequestDTO("0".repeat(64), "x.mp4", "video/mp4", 1L, "original")));
        assertTrue(denied.status().is4xxClientError(), "无项目访问权的用户必须被拒");
    }

    @Test
    void initiateAndCompleteProbeStorageOutsideTransaction() throws Exception {
        AtomicBoolean txActive = new AtomicBoolean(false);
        AtomicInteger txCount = new AtomicInteger(0);
        PlatformTransactionManager recordingTx = new PlatformTransactionManager() {
            @Override
            public TransactionStatus getTransaction(TransactionDefinition definition) {
                txActive.set(true);
                txCount.incrementAndGet();
                return new SimpleTransactionStatus();
            }
            @Override
            public void commit(TransactionStatus status) { txActive.set(false); }
            @Override
            public void rollback(TransactionStatus status) { txActive.set(false); }
        };
        AssetCaseImpl txService = new AssetCaseImpl(projects, assets(), files(), objects, currentUser, storage,
                new FakeSigner(), objectMapper, featureFlags(), audit(),
                new ProjectAccessGuard(projects, currentUser), recordingTx);

        AtomicBoolean existsRanInTx = new AtomicBoolean(false);
        storage.onExists = () -> { if (txActive.get()) existsRanInTx.set(true); };

        AssetResponseDTO asset = newAsset();
        byte[] bytes = "tx-boundary-bytes".getBytes();
        String hash = sha256(bytes);

        // 对象未命中时 initiateUpload 不应开启任何数据库事务
        assertEquals("upload_required", txService.initiateUpload("prj_1", asset.assetId(),
                new InitiateUploadRequestDTO(hash, "clip.mp4", "video/mp4", (long) bytes.length, "original")).status());
        assertEquals(0, txCount.get());

        // 对象就绪后 initiateUpload 与 completeUpload 都在事务外执行 storage.exists，仅短事务落库
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://tx-obj", bytes.length, "video/mp4", "ready", Instant.now()));
        assertEquals("ready", txService.initiateUpload("prj_1", asset.assetId(),
                new InitiateUploadRequestDTO(hash, "clip.mp4", "video/mp4", (long) bytes.length, "original")).status());
        assertEquals(1, txCount.get());
        assertEquals(false, existsRanInTx.get());

        txService.completeUpload("prj_1", asset.assetId(),
                new CompleteUploadRequestDTO(hash, "original", "clip.mp4", null));
        assertEquals(2, txCount.get());
        assertEquals(false, existsRanInTx.get());
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            public Boolean findOverride(String key) { return null; }
            public FeatureFlagEntity findByKey(String key) { return null; }
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            public void insert(AuditLogEntity log) { }
            public List<AuditLogEntity> list(String q, String p, Instant f, Instant t, int l, int o) { return List.of(); }
            public long count(String q, String p, Instant f, Instant t) { return 0; }
        };
        return new AuditLogCaseImpl(repo, new ObjectMapper(), new SimpleMeterRegistry(), () -> null);
    }

    private static final class FakeStorage implements StorageService {

        /** 模拟「对象行 ready 但物理对象已不在」的 uri 集合。 */
        final List<String> missing = new ArrayList<>();
        Runnable onExists;

        @Override
        public boolean exists(String storageUri) {
            if (onExists != null) onExists.run();
            return !missing.contains(storageUri);
        }

        int storeCalls;
        private int seq;

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            storeCalls++;
            String hash;
            try {
                hash = sha256(file.content());
            } catch (Exception exception) {
                throw new IllegalStateException(exception);
            }
            return new StoredFile("storage://uri-" + (seq++), hash, file.content().length,
                    file.originalFilename(), file.contentType());
        }

        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        public StoredContent read(String storageUri) {
            throw new UnsupportedOperationException();
        }

        public void delete(String storageUri) { }
    }

    private static final class FakeSigner implements AssetDeliverySigner {
        public String sign(String projectId, String assetId, String fileId, String ownerUserId, long exp) {
            return "s";
        }
        public boolean verify(String projectId, String assetId, String fileId, String ownerUserId,
                              long exp, String signature) {
            return true;
        }
    }
}
