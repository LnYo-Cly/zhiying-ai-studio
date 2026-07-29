package io.github.lnyocly.zhiying.asset.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.asset.api.AssetFileResponse;
import io.github.lnyocly.zhiying.asset.api.AssetResponse;
import io.github.lnyocly.zhiying.asset.api.CreateAssetRequest;
import io.github.lnyocly.zhiying.asset.api.UpdateAssetRequest;
import io.github.lnyocly.zhiying.asset.persistence.AssetEntity;
import io.github.lnyocly.zhiying.asset.persistence.AssetFileEntity;
import io.github.lnyocly.zhiying.asset.persistence.AssetFileMapper;
import io.github.lnyocly.zhiying.asset.persistence.AssetMapper;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.ops.application.AuditLogService;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import io.github.lnyocly.zhiying.project.persistence.ProjectEntity;
import io.github.lnyocly.zhiying.project.persistence.ProjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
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
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeStorage storage = new FakeStorage();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Boolean> flags = new HashMap<>();
    private AssetService service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        service = new AssetService(projects, assets, files, currentUser, storage, objectMapper, featureFlags(), audit());
        projects.insert(new ProjectEntity("prj_owner", "usr_owner", "项目", null, "active", null, Instant.now(), Instant.now()));
        projects.insert(new ProjectEntity("prj_other", "usr_other", "别人的项目", null, "active", null, Instant.now(), Instant.now()));
    }

    @Test
    void createsAssetEnvelopeWithNormalizedTagsAndMetadata() {
        AssetResponse response = service.create("prj_owner", new CreateAssetRequest(
                "character",
                "  女主-洛宁  ",
                List.of(" main ", "main", "episode-1"),
                null,
                objectMapper.createObjectNode().put("canonicalModel", "web/lib/zhiying/asset-model.ts compatible payload")
        ));

        assertEquals("asset.v1", response.schemaVersion());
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
                () -> service.create("prj_owner", new CreateAssetRequest("bad", "x", List.of(), null, null)));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, problem.status());
        assertEquals("asset_type_unsupported", problem.code());
    }

    @Test
    void rejectsInvalidMetadataEnvelope() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create("prj_owner", new CreateAssetRequest("scene", "场景", null, null, objectMapper.createArrayNode())));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, problem.status());
        assertEquals("asset_metadata_invalid", problem.code());
    }

    @Test
    void rejectsOtherUsersProjectAsNotFound() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create("prj_other", new CreateAssetRequest("scene", "场景", null, null, objectMapper.createObjectNode())));
        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("project_not_found", problem.code());
    }

    @Test
    void assetWriteKillSwitchRejectsWritesButKeepsReads() {
        AssetResponse created = service.create("prj_owner", new CreateAssetRequest("scene", "场景", null, null, objectMapper.createObjectNode()));
        flags.put(FeatureFlagService.ASSET_WRITE, false);

        assertEquals(created.assetId(), service.get("prj_owner", created.assetId()).assetId());
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.update("prj_owner", created.assetId(), new UpdateAssetRequest("新场景", null, null, null)));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("asset_write_disabled", problem.code());
    }

    @Test
    void uploadsFileAndUpdatesPreviewUri() {
        AssetResponse created = service.create("prj_owner", new CreateAssetRequest("reference_image", "参考图", null, null, objectMapper.createObjectNode()));
        AssetFileResponse fileResponse = service.upload(
                "prj_owner",
                created.assetId(),
                "preview",
                new MockMultipartFile("file", "cover.png", "image/png", "cover".getBytes())
        );

        AssetResponse afterUpload = service.get("prj_owner", created.assetId());
        assertEquals(fileResponse.storageUri(), afterUpload.previewUri());
        assertEquals(fileResponse.storageUri(), afterUpload.storageUri());
        assertEquals(1, afterUpload.files().size());
        assertEquals("preview", afterUpload.files().get(0).kind());
        assertTrue(afterUpload.files().get(0).storageUri().startsWith("storage://"));
    }

    @Test
    void updatesAssetAndSoftDeletesIt() {
        AssetResponse created = service.create("prj_owner", new CreateAssetRequest("prop", "道具", List.of("foo"), null, objectMapper.createObjectNode().put("x", 1)));

        AssetResponse updated = service.update("prj_owner", created.assetId(), new UpdateAssetRequest("新道具", List.of("bar"), "archived", objectMapper.createObjectNode().put("y", 2)));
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
        AssetResponse created = service.create("prj_owner", new CreateAssetRequest("scene", "场景", null, null, objectMapper.createObjectNode()));
        currentUser.userId = "usr_other";
        ApiProblem get = assertThrows(ApiProblem.class, () -> service.get("prj_owner", created.assetId()));
        ApiProblem update = assertThrows(ApiProblem.class, () -> service.update("prj_owner", created.assetId(), new UpdateAssetRequest("x", null, null, null)));
        ApiProblem delete = assertThrows(ApiProblem.class, () -> service.delete("prj_owner", created.assetId()));
        assertEquals("project_not_found", get.code());
        assertEquals("project_not_found", update.code());
        assertEquals("project_not_found", delete.code());
    }

    @Test
    void listsOnlyMatchingAssets() {
        service.create("prj_owner", new CreateAssetRequest("scene", "场景", List.of("one"), null, objectMapper.createObjectNode()));
        service.create("prj_owner", new CreateAssetRequest("prop", "道具", List.of("two"), "archived", objectMapper.createObjectNode()));

        assertEquals(2, service.list("prj_owner", null, null).assets().size());
        assertEquals(1, service.list("prj_owner", "scene", null).assets().size());
        assertEquals(1, service.list("prj_owner", null, "archived").assets().size());
    }

    private static class FakeCurrentUser extends CurrentUserService {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private FeatureFlagService featureFlags() {
        return new FeatureFlagService(flags::get, true, true, true, true);
    }

    private AuditLogService audit() {
        return new AuditLogService(log -> 1, objectMapper, new SimpleMeterRegistry());
    }

    private static class InMemoryProjects implements ProjectMapper {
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

    private static class InMemoryAssets implements AssetMapper {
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

    private static class InMemoryFiles implements AssetFileMapper {
        private final Map<String, AssetFileEntity> byId = new HashMap<>();

        @Override
        public List<AssetFileEntity> listByAsset(String assetId) {
            return byId.values().stream()
                    .filter(file -> assetId.equals(file.getAssetId()))
                    .sorted(Comparator.comparing(AssetFileEntity::getCreatedAt))
                    .toList();
        }

        @Override
        public int insert(AssetFileEntity file) {
            byId.put(file.getId(), file);
            return 1;
        }
    }

    private static class FakeStorage implements StorageService {
        @Override
        public StoredFile store(String projectId, String assetId, String kind, org.springframework.web.multipart.MultipartFile file) {
            return new StoredFile(
                    "storage://projects/" + projectId + "/assets/" + assetId + "/" + kind + "/" + file.getOriginalFilename(),
                    "deadbeef",
                    file.getSize(),
                    file.getOriginalFilename(),
                    file.getContentType()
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
    }
}
