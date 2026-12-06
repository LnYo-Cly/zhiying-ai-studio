package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.library.dto.AssetFileResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.CreateAssetRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.UpdateAssetRequestDTO;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AssetServiceTest {

    private final InMemoryProjects projects = new InMemoryProjects();
    private final InMemoryAssets assets = new InMemoryAssets();
    private final InMemoryFiles files = new InMemoryFiles();
    private final FakeLibraryObjects objects = new FakeLibraryObjects(this::liveReferences);
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeStorage storage = new FakeStorage();
    private final FakeDeliverySigner deliverySigner = new FakeDeliverySigner();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Boolean> flags = new HashMap<>();
    private AssetCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        service = new AssetCaseImpl(projects, assets, files, objects, currentUser, storage, deliverySigner, objectMapper, featureFlags(), audit(), new io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard(projects, currentUser));
        projects.insert(new ProjectEntity("prj_owner", "usr_owner", "项目", null, "active", null, Instant.now(), Instant.now()));
        projects.insert(new ProjectEntity("prj_other", "usr_other", "别人的项目", null, "active", null, Instant.now(), Instant.now()));
    }

    @Test
    void createsAssetEnvelopeWithNormalizedTagsAndMetadata() {
        AssetResponseDTO response = service.create("prj_owner", new CreateAssetRequestDTO(
                "character",
                "  女主-洛宁  ",
                List.of(" main ", "main", "episode-1"),
                null,
                objectMapper.createObjectNode().put("canonicalModel", "web/lib/zhiying/asset-model.ts compatible payload")
        ));

        assertEquals("asset.v2", response.schemaVersion());
        assertTrue(response.assetId().startsWith("ast_"));
        assertEquals("character", response.type());
        assertEquals("女主-洛宁", response.name());
        assertEquals(List.of("main", "episode-1"), response.tags());
        assertTrue(response.metadata().has("canonicalModel"));
        assertEquals(0, response.files().size());
    }

    @Test
    void rejectsUnsupportedType() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create("prj_owner", new CreateAssetRequestDTO("bad", "x", List.of(), null, null)));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, problem.status());
        assertEquals("asset_type_unsupported", problem.code());
    }

    @Test
    void rejectsInvalidMetadataEnvelope() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create("prj_owner", new CreateAssetRequestDTO("scene", "场景", null, null, objectMapper.createArrayNode())));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, problem.status());
        assertEquals("asset_metadata_invalid", problem.code());
    }

    @Test
    void rejectsOtherUsersProjectAsNotFound() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create("prj_other", new CreateAssetRequestDTO("scene", "场景", null, null, objectMapper.createObjectNode())));
        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("project_not_found", problem.code());
    }

    @Test
    void assetWriteKillSwitchRejectsWritesButKeepsReads() {
        AssetResponseDTO created = service.create("prj_owner", new CreateAssetRequestDTO("scene", "场景", null, null, objectMapper.createObjectNode()));
        flags.put(FeatureFlagCaseImpl.ASSET_WRITE, false);

        assertEquals(created.assetId(), service.get("prj_owner", created.assetId()).assetId());
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.update("prj_owner", created.assetId(), new UpdateAssetRequestDTO("新场景", null, null, null)));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("asset_write_disabled", problem.code());
    }

    @Test
    void uploadsFileAndUpdatesPreviewUri() {
        AssetResponseDTO created = service.create("prj_owner", new CreateAssetRequestDTO("reference_image", "参考图", null, null, objectMapper.createObjectNode()));
        AssetFileResponseDTO fileResponse = service.upload(
                "prj_owner",
                created.assetId(),
                "preview",
                new MockMultipartFile("file", "cover.png", "image/png", "cover".getBytes())
        );

        AssetResponseDTO afterUpload = service.get("prj_owner", created.assetId());
        assertNull(afterUpload.previewUri());
        assertNull(afterUpload.storageUri());
        assertNotNull(afterUpload.deliveryUrl());
        assertEquals(1, afterUpload.files().size());
        assertEquals("preview", afterUpload.files().get(0).kind());
        assertNull(afterUpload.files().get(0).storageUri());
        assertNotNull(afterUpload.files().get(0).deliveryUrl());
    }

    @Test
    void uploadRunsStorageWriteOutsideTransaction() throws Exception {
        RecordingTransactionManager tx = new RecordingTransactionManager();
        boolean[] txDuringStore = { true };
        boolean[] txDuringFileInsert = { false };
        storage.onStore = () -> txDuringStore[0] = tx.isActive();
        files.onInsert = () -> txDuringFileInsert[0] = tx.isActive();
        AssetCaseImpl txService = new AssetCaseImpl(
                projects, assets, files, objects, currentUser, storage, deliverySigner, objectMapper,
                featureFlags(), audit(), new io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard(projects, currentUser), tx);
        AssetResponseDTO created = txService.create("prj_owner", new CreateAssetRequestDTO(
                "reference_image", "参考图", null, null, objectMapper.createObjectNode()));

        txService.upload("prj_owner", created.assetId(), "original",
                new MockMultipartFile("file", "ref.png", "image/png", "img-bytes".getBytes()));

        assertFalse(AssetCaseImpl.class
                .getMethod("upload", String.class, String.class, String.class, org.springframework.web.multipart.MultipartFile.class)
                .isAnnotationPresent(org.springframework.transaction.annotation.Transactional.class));
        assertFalse(txDuringStore[0]);
        assertTrue(txDuringFileInsert[0]);
        assertEquals(1, tx.commits());
    }

    @Test
    void updatesAssetAndSoftDeletesIt() {
        AssetResponseDTO created = service.create("prj_owner", new CreateAssetRequestDTO("prop", "道具", List.of("foo"), null, objectMapper.createObjectNode().put("x", 1)));

        AssetResponseDTO updated = service.update("prj_owner", created.assetId(), new UpdateAssetRequestDTO("新道具", List.of("bar"), "archived", objectMapper.createObjectNode().put("y", 2)));
        assertEquals("新道具", updated.name());
        assertEquals(List.of("bar"), updated.tags());
        assertEquals("archived", updated.status());
        assertTrue(updated.metadata().has("y"));

        service.delete("prj_owner", created.assetId());
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.get("prj_owner", created.assetId()));
        assertEquals("asset_not_found", problem.code());
        assertEquals(0, service.list("prj_owner", null, null).assets().size());
    }

    @Test
    void nonOwnerCannotReadOrUpdateOrDeleteAsset() {
        AssetResponseDTO created = service.create("prj_owner", new CreateAssetRequestDTO("scene", "场景", null, null, objectMapper.createObjectNode()));
        currentUser.userId = "usr_other";
        ApiProblem get = assertThrows(ApiProblem.class, () -> service.get("prj_owner", created.assetId()));
        ApiProblem update = assertThrows(ApiProblem.class, () -> service.update("prj_owner", created.assetId(), new UpdateAssetRequestDTO("x", null, null, null)));
        ApiProblem delete = assertThrows(ApiProblem.class, () -> service.delete("prj_owner", created.assetId()));
        assertEquals("project_not_found", get.code());
        assertEquals("project_not_found", update.code());
        assertEquals("project_not_found", delete.code());
    }

    @Test
    void listsOnlyMatchingAssets() {
        service.create("prj_owner", new CreateAssetRequestDTO("scene", "场景", List.of("one"), null, objectMapper.createObjectNode()));
        service.create("prj_owner", new CreateAssetRequestDTO("prop", "道具", List.of("two"), "archived", objectMapper.createObjectNode()));

        assertEquals(2, service.list("prj_owner", null, null).assets().size());
        assertEquals(1, service.list("prj_owner", "scene", null).assets().size());
        assertEquals(1, service.list("prj_owner", null, "archived").assets().size());
    }

    @Test
    void listBatchesAssetFileLookupsIntoSingleQuery() {
        AssetResponseDTO a1 = service.create("prj_owner", new CreateAssetRequestDTO("character", "角色A", null, null, objectMapper.createObjectNode()));
        AssetResponseDTO a2 = service.create("prj_owner", new CreateAssetRequestDTO("scene", "场景B", null, null, objectMapper.createObjectNode()));
        AssetResponseDTO a3 = service.create("prj_owner", new CreateAssetRequestDTO("prop", "道具C", null, null, objectMapper.createObjectNode()));
        AssetFileResponseDTO a1Orig = service.upload("prj_owner", a1.assetId(), "original",
                new MockMultipartFile("file", "a1.png", "image/png", "orig".getBytes()));
        AssetFileResponseDTO a1Prev = service.upload("prj_owner", a1.assetId(), "preview",
                new MockMultipartFile("file", "a1-prev.png", "image/png", "prev".getBytes()));
        service.upload("prj_owner", a2.assetId(), "original",
                new MockMultipartFile("file", "a2.png", "image/png", "a2".getBytes()));
        files.resetCallCounters();

        List<AssetResponseDTO> listed = service.list("prj_owner", null, null).assets();

        assertEquals(3, listed.size());
        assertEquals(1, files.listByAssetsCalls, "list() 应只触发一次批量文件查询");
        assertEquals(0, files.listByAssetCalls, "list() 不得按资产逐条查文件");
        AssetResponseDTO listedA1 = listed.stream().filter(a -> a.assetId().equals(a1.assetId())).findFirst().orElseThrow();
        AssetResponseDTO listedA3 = listed.stream().filter(a -> a.assetId().equals(a3.assetId())).findFirst().orElseThrow();
        assertEquals(2, listedA1.files().size());
        assertTrue(listedA1.deliveryUrl().contains("/files/" + a1Prev.fileId() + "/content?"),
                "有 preview 文件时优先作为主投递地址");
        assertFalse(listedA1.deliveryUrl().contains("/files/" + a1Orig.fileId() + "/content?"));
        assertTrue(listedA3.files().isEmpty());
        assertNull(listedA3.deliveryUrl());
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private long liveReferences(String contentHash) {
        return files.byId.values().stream()
                .filter(file -> contentHash.equals(file.getObjectHash()))
                .map(AssetFileEntity::getAssetId)
                .distinct()
                .filter(assetId -> {
                    AssetEntity asset = assets.byId.get(assetId);
                    return asset != null && asset.getDeletedAt() == null;
                })
                .count();
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) { return flags.get(key); }
            @Override
            public FeatureFlagEntity findByKey(String key) { return null; }
            @Override
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            @Override
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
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
        return new AuditLogCaseImpl(repo, objectMapper, new SimpleMeterRegistry(), () -> null);
    }

    private static class InMemoryProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> byId = new HashMap<>();

        @Override
        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return byId.values().stream()
                    .filter(project -> ownerUserId.equals(project.getOwnerUserId()))
                    .filter(project -> project.getDeletedAt() == null)
                    .sorted(Comparator.comparing(ProjectEntity::getUpdatedAt).reversed())
                    .toList();
        }

        @Override
        public ProjectEntity findOwned(String id, String ownerUserId) {
            ProjectEntity project = byId.get(id);
            if (project == null || project.getDeletedAt() != null || !ownerUserId.equals(project.getOwnerUserId())) {
                return null;
            }
            return project;
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }

        @Override
        public int insert(ProjectEntity project) {
            byId.put(project.getId(), project);
            return 1;
        }

        @Override
        public int updateOwned(ProjectEntity project) {
            ProjectEntity stored = findOwned(project.getId(), project.getOwnerUserId());
            if (stored == null) {
                return 0;
            }
            byId.put(project.getId(), project);
            return 1;
        }

        @Override
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            ProjectEntity project = findOwned(id, ownerUserId);
            if (project == null) {
                return 0;
            }
            project.setDeletedAt(deletedAt);
            project.setUpdatedAt(updatedAt);
            return 1;
        }
    }

    private static class InMemoryAssets implements AssetRepository {
        private final Map<String, AssetEntity> byId = new HashMap<>();

        @Override
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
            return byId.values().stream()
                    .filter(asset -> projectId.equals(asset.getProjectId()))
                    .filter(asset -> ownerUserId.equals(asset.getOwnerUserId()))
                    .filter(asset -> asset.getDeletedAt() == null)
                    .sorted(Comparator.comparing(AssetEntity::getUpdatedAt).reversed())
                    .toList();
        }

        @Override
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
            AssetEntity asset = byId.get(assetId);
            if (asset == null || asset.getDeletedAt() != null
                    || !projectId.equals(asset.getProjectId())
                    || !ownerUserId.equals(asset.getOwnerUserId())) {
                return null;
            }
            return asset;
        }

        @Override
        public int insert(AssetEntity asset) {
            byId.put(asset.getId(), asset);
            return 1;
        }

        @Override
        public int updateOwned(AssetEntity asset) {
            AssetEntity stored = findOwned(asset.getProjectId(), asset.getId(), asset.getOwnerUserId());
            if (stored == null) {
                return 0;
            }
            byId.put(asset.getId(), asset);
            return 1;
        }

        @Override
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            AssetEntity asset = findOwned(projectId, assetId, ownerUserId);
            if (asset == null) {
                return 0;
            }
            asset.setDeletedAt(deletedAt);
            asset.setUpdatedAt(updatedAt);
            return 1;
        }
    }

    private static class InMemoryFiles implements AssetFileRepository {
        private final Map<String, AssetFileEntity> byId = new HashMap<>();
        int listByAssetCalls;
        int listByAssetsCalls;

        void resetCallCounters() {
            listByAssetCalls = 0;
            listByAssetsCalls = 0;
        }

        @Override
        public List<AssetFileEntity> listByAsset(String assetId) {
            listByAssetCalls++;
            return filesFor(assetId);
        }

        @Override
        public Map<String, List<AssetFileEntity>> listByAssets(Collection<String> assetIds) {
            listByAssetsCalls++;
            if (assetIds == null || assetIds.isEmpty()) {
                return Map.of();
            }
            Map<String, List<AssetFileEntity>> grouped = new LinkedHashMap<>();
            for (String assetId : assetIds) {
                if (assetId != null && !assetId.isBlank() && !grouped.containsKey(assetId)) {
                    grouped.put(assetId, filesFor(assetId));
                }
            }
            return grouped;
        }

        private List<AssetFileEntity> filesFor(String assetId) {
            return byId.values().stream()
                    .filter(file -> assetId.equals(file.getAssetId()))
                    .sorted(Comparator.comparing(AssetFileEntity::getCreatedAt))
                    .toList();
        }

        private Runnable onInsert;

        @Override
        public int insert(AssetFileEntity file) {
            if (onInsert != null) {
                onInsert.run();
            }
            byId.put(file.getId(), file);
            return 1;
        }
    }

    private static class FakeStorage implements StorageService {
        private Runnable onStore;

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            if (onStore != null) {
                onStore.run();
            }
            return new StoredFile(
                    "storage://projects/" + projectId + "/assets/" + assetId + "/" + kind + "/" + file.originalFilename(),
                    "deadbeef",
                    file.content().length,
                    file.originalFilename(),
                    file.contentType()
            );
        }

        @Override
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            return new StoredFile(
                    "storage://projects/" + projectId + "/" + kind + "/source",
                    "deadbeef",
                    0,
                    "source",
                    null
            );
        }

        @Override
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            return new StoredFile(
                    "storage://projects/" + projectId + "/" + kind + "/base64",
                    "deadbeef",
                    0,
                    "base64",
                    contentType
            );
        }

        @Override
        public StoredContent read(String storageUri) {
            return new StoredContent("content".getBytes(), "text/plain");
        }

        @Override
        public void delete(String storageUri) {
        }
    }

    private static class FakeDeliverySigner implements AssetDeliverySigner {
        @Override
        public String sign(String projectId, String assetId, String fileId, String ownerUserId, long expiresEpochSecond) {
            return "signature";
        }

        @Override
        public boolean verify(String projectId, String assetId, String fileId, String ownerUserId,
                              long expiresEpochSecond, String signature) {
            return "signature".equals(signature);
        }
    }
}
