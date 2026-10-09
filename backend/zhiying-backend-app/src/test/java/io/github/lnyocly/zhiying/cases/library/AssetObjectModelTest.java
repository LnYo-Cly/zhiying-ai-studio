package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.CreateAssetRequestDTO;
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
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionSynchronization;

import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W3a 双层模型:对象表内容寻址判重、引用计数删除、提交后物理删。
 * FakeStorage 记 store/delete 调用,Fakes 用同一 map 语义跑通 活引用=资产未软删。
 */
class AssetObjectModelTest {

    private final Map<String, ProjectEntity> projectRows = new HashMap<>();
    private final Map<String, AssetEntity> assetRows = new HashMap<>();
    private final Map<String, AssetFileEntity> fileRows = new HashMap<>();
    private final FakeStorage storage = new FakeStorage();
    private AssetCaseImpl service;
    private FakeLibraryObjects objects;

    private final ProjectRepository projects = new ProjectRepository() {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public ProjectEntity findOwned(String id, String ownerUserId) { return projectRows.get(id); }
        public String findRole(String projectId, String userId) {
            return projectRows.containsKey(projectId) ? ROLE_OWNER : null;
        }
        public int insert(ProjectEntity project) { projectRows.put(project.getId(), project); return 1; }
        public int updateOwned(ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant d, Instant u) { return 1; }
    };

    private final CurrentUserPort currentUser = () -> "usr_owner";

    @BeforeEach
    void setUp() {
        objects = new FakeLibraryObjects(this::liveReferences);
        service = new AssetCaseImpl(projects, assets(), files(), objects, currentUser, storage,
                new FakeSigner(), new ObjectMapper(), featureFlags(), audit(),
                new ProjectAccessGuard(projects, currentUser));
        projectRows.put("prj_1", new ProjectEntity("prj_1", "usr_owner", "p", null, "active", null,
                Instant.now(), Instant.now()));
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
                                       Instant deletedAt, Instant updatedAt) {
                AssetEntity a = assetRows.get(assetId);
                if (a == null || a.getDeletedAt() != null) return 0;
                a.setDeletedAt(deletedAt);
                return 1;
            }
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
        return service.create("prj_1", new CreateAssetRequestDTO(
                "reference_image", "图", List.of(), null, null));
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    @Test
    void secondUploadOfSameContentOnlyCreatesReferenceRow() throws Exception {
        AssetResponseDTO a = newAsset();
        AssetResponseDTO b = newAsset();
        byte[] same = "identical-bytes".getBytes();
        String hash = sha256(same);

        service.upload("prj_1", a.assetId(), "original",
                new MockMultipartFile("f", "a.png", "image/png", same));
        service.upload("prj_1", b.assetId(), "original",
                new MockMultipartFile("f", "b.png", "image/png", same));

        // 判重命中:第二次上传零物理写,只多一条引用行指向同一规范对象。
        assertEquals(1, storage.storeCalls);
        assertEquals(1, objects.findByHash(hash) != null ? 1 : 0);
        assertEquals(2, fileRows.size());
        List<AssetFileEntity> rows = new ArrayList<>(fileRows.values());
        assertEquals(hash, rows.get(0).getObjectHash());
        assertEquals(hash, rows.get(1).getObjectHash());
        assertEquals(rows.get(0).getStorageUri(), rows.get(1).getStorageUri());
    }

    @Test
    void deleteUsesReferenceCountAndPhysicallyDeletesOnlyAtZero() {
        AssetResponseDTO a = newAsset();
        AssetResponseDTO b = newAsset();
        byte[] same = "shared-bytes".getBytes();
        try {
            service.upload("prj_1", a.assetId(), "original",
                    new MockMultipartFile("f", "a.png", "image/png", same));
            service.upload("prj_1", b.assetId(), "original",
                    new MockMultipartFile("f", "b.png", "image/png", same));
        } catch (Exception ignored) {
        }
        String hash;
        try {
            hash = sha256(same);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }

        // 删第一个:另一引用仍活,物理对象保留,行保留。
        service.delete("prj_1", a.assetId());
        assertTrue(storage.deleted.isEmpty());
        assertEquals("ready", objects.findByHash(hash).getStatus());

        // 删第二个:活引用归零 → deleting → 提交后物理删 + 行条件删。
        service.delete("prj_1", b.assetId());
        assertEquals(1, storage.deleted.size());
        assertNull(objects.findByHash(hash));
    }

    @Test
    void physicalDeleteRunsAfterCommitNotInsideTransaction() {
        AssetResponseDTO a = newAsset();
        byte[] bytes = "tx-guarded".getBytes();
        service.upload("prj_1", a.assetId(), "original",
                new MockMultipartFile("f", "x.png", "image/png", bytes));

        // 模拟事务同步激活态:提交前不得物理删。
        TransactionSynchronizationManager.initSynchronization();
        try {
            service.delete("prj_1", a.assetId());
            assertTrue(storage.deleted.isEmpty(), "commit 前不得物理删对象");
            for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
                sync.afterCommit();
            }
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
        assertEquals(1, storage.deleted.size(), "提交后必须物理删对象");
    }

    @Test
    void reviveDuringDeletingKeepsNewObjectRow() throws Exception {
        // 并发竞态:对象已标 deleting,此时同哈希新上传复活它并换新 uri。
        byte[] bytes = "revive-me".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://old", 9, "image/png", "ready", Instant.now()));
        objects.markDeleting(hash);

        // upsert 复活:deleting → ready,uri 换为新写入的规范 uri。
        LibraryObjectEntity revived = objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://new", 9, "image/png", "ready", Instant.now()));
        assertEquals("ready", revived.getStatus());
        assertEquals("storage://new", revived.getStorageUri());

        // 删除方提交后的条件删按旧 uri 执行 → 不得误删复活行。
        assertEquals(0, objects.deleteByHashAndUri(hash, "storage://old"));
        assertNotNull(objects.findByHash(hash));
        assertEquals(1, objects.deleteByHashAndUri(hash, "storage://new"));
    }

    @Test
    void deletingStatusObjectIsNotReusedForUploadDedup() {
        byte[] bytes = "deleting-not-reusable".getBytes();
        try {
            objects.upsertEnsureReady(new LibraryObjectEntity(
                    sha256(bytes), "storage://old", 10, "image/png", "ready", Instant.now()));
            objects.markDeleting(sha256(bytes));
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }

        AssetResponseDTO a = newAsset();
        service.upload("prj_1", a.assetId(), "original",
                new MockMultipartFile("f", "n.png", "image/png", bytes));

        // deleting 中的对象不得被当 ready 复用:本次重新物理写并复活对象行。
        assertEquals(1, storage.storeCalls);
        assertEquals("storage://new-uri-0", fileRows.values().iterator().next().getStorageUri());
    }

    @Test
    void readyObjectMissingOnStorageIsRestoredInsteadOfFalselyReused() throws Exception {
        byte[] bytes = "missing-on-storage".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://gone", 10, "image/png", "ready", Instant.now()));
        storage.missing.add("storage://gone");

        AssetResponseDTO a = newAsset();
        service.upload("prj_1", a.assetId(), "original",
                new MockMultipartFile("f", "n.png", "image/png", bytes));

        assertEquals(1, storage.storeCalls, "对象行 ready 但物理对象缺失时必须重新落盘");
        // 陷阱:upsertEnsureReady 在 ready 时保留旧 uri,必须先 markDeleting 才会采用新 uri。
        assertEquals("storage://new-uri-0", objects.findByHash(hash).getStorageUri(),
                "对象行必须换成新写入的 uri,否则仍指着死地址");
        assertEquals("storage://new-uri-0", fileRows.values().iterator().next().getStorageUri());
    }

    @Test
    void reachableObjectIsReusedWithoutPhysicalWrite() throws Exception {
        byte[] bytes = "reachable-dedup".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://here", 10, "image/png", "ready", Instant.now()));

        AssetResponseDTO a = newAsset();
        service.upload("prj_1", a.assetId(), "original",
                new MockMultipartFile("f", "n.png", "image/png", bytes));

        assertEquals(0, storage.storeCalls, "对象可达时不得产生额外物理写");
        assertEquals("storage://here", fileRows.values().iterator().next().getStorageUri());
    }

    @Test
    void unreachableStorageFailsUploadInsteadOfReportingFalseSuccess() throws Exception {
        byte[] bytes = "unreachable-storage".getBytes();
        String hash = sha256(bytes);
        objects.upsertEnsureReady(new LibraryObjectEntity(
                hash, "storage://x", 10, "image/png", "ready", Instant.now()));
        storage.unreachable = true;

        AssetResponseDTO a = newAsset();
        assertThrows(ServiceProblem.class, () -> service.upload("prj_1", a.assetId(), "original",
                        new MockMultipartFile("f", "n.png", "image/png", bytes)),
                "问不到可达性时不得报成功,必须如实失败");
        assertEquals(0, storage.storeCalls);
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
        /** 模拟存储不可达:exists 抛异常而不是返回 false(问不到 ≠ 不存在)。 */
        boolean unreachable;

        @Override
        public boolean exists(String storageUri) {
            if (unreachable) {
                throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
            }
            return !missing.contains(storageUri);
        }

        int storeCalls;
        final List<String> deleted = new ArrayList<>();
        private int seq;

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            storeCalls++;
            String hash;
            try {
                hash = sha256(file.content());
            } catch (Exception exception) {
                throw new IllegalStateException(exception);
            }
            return new StoredFile("storage://new-uri-" + (seq++), hash, file.content().length,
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

        public void delete(String storageUri) {
            deleted.add(storageUri);
        }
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
