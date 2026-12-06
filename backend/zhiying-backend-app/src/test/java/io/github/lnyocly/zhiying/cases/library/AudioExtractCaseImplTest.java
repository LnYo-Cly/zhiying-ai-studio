package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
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
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 音轨提取：owner 视频 → 新 audio 资产行 + 文件行 + deliveryUrl；判重零物理写。 */
class AudioExtractCaseImplTest {

    private final InMemoryAssets assets = new InMemoryAssets();
    private final InMemoryFiles files = new InMemoryFiles();
    private final InMemoryObjects objects = new InMemoryObjects();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAudioExtract audioExtract = new FakeAudioExtract();
    private AudioExtractCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        AssetDeliverySigner signer = new AssetDeliverySigner() {
            @Override
            public String sign(String projectId, String assetId, String fileId, String ownerUserId, long expires) {
                return "sig";
            }

            @Override
            public boolean verify(String projectId, String assetId, String fileId, String ownerUserId, long expires, String signature) {
                return true;
            }
        };
        service = new AudioExtractCaseImpl(assets, files, objects, currentUser, storage,
                audioExtract, signer,
                new ObjectMapper(), new FeatureFlagCaseImpl(new FakeFlags(), true, true, true, false), audit());
        assets.insert(asset("ast_video", "usr_owner", "video", "storage://media/v1"));
    }

    @Test
    void ownerExtractsAudioFromVideo() {
        AssetResponseDTO response = service.extractAudio("ast_video");

        assertEquals("audio", response.type());
        assertTrue(response.name().endsWith(" 音轨"), response.name());
        assertNotNull(response.deliveryUrl());
        assertTrue(response.deliveryUrl().contains("/content?expires="), response.deliveryUrl());
        assertEquals(1, response.files().size());
        assertEquals("audio/wav", response.files().get(0).contentType());

        AssetEntity created = assets.byId.get(response.assetId());
        assertNotNull(created);
        assertEquals("prj_1", created.getProjectId());
        assertEquals("storage://objects/wav1", created.getStorageUri());
        assertEquals(1, storage.stored);
    }

    @Test
    void dedupHitSkipsPhysicalWrite() {
        service.extractAudio("ast_video");
        int storedAfterFirst = storage.stored;
        AssetResponseDTO again = service.extractAudio("ast_video");
        assertEquals(storedAfterFirst, storage.stored);
        assertNotNull(again.assetId());
    }

    @Test
    void shareMemberCannotExtract() {
        assets.memberProjects.add("prj_1");
        currentUser.userId = "usr_member";
        ApiProblem forbidden = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_video"));
        assertEquals(HttpStatus.FORBIDDEN, forbidden.status());
        assertEquals("asset_forbidden", forbidden.code());
    }

    @Test
    void outsiderGetsNotFound() {
        currentUser.userId = "usr_outsider";
        ApiProblem missing = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_video"));
        assertEquals("asset_not_found", missing.code());
    }

    @Test
    void nonVideoOrMissingSourceIsNotExtractable() {
        assets.insert(asset("ast_image", "usr_owner", "reference_image", "storage://media/i1"));
        ApiProblem type = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_image"));
        assertEquals(HttpStatus.BAD_REQUEST, type.status());
        assertEquals("asset_not_extractable", type.code());

        assets.insert(asset("ast_nofile", "usr_owner", "video", null));
        ApiProblem nofile = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_nofile"));
        assertEquals("asset_not_extractable", nofile.code());
    }

    @Test
    void ffmpegUnavailableMapsTo503AndFailureMapsTo400() {
        audioExtract.available = false;
        ApiProblem unavailable = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_video"));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, unavailable.status());
        assertEquals("audio_extract_unavailable", unavailable.code());
        assertEquals(0, storage.readCalls);

        audioExtract.available = true;
        audioExtract.failure = new IllegalStateException("no audio stream");
        ApiProblem failed = assertThrows(ApiProblem.class, () -> service.extractAudio("ast_video"));
        assertEquals(HttpStatus.BAD_REQUEST, failed.status());
        assertEquals("asset_not_extractable", failed.code());
        assertEquals(1, storage.readCalls);
    }

    @Test
    void extractAudioRunsStorageAndFfmpegOutsideTransaction() throws Exception {
        RecordingTransactionManager tx = new RecordingTransactionManager();
        boolean[] txDuringRead = { true };
        boolean[] txDuringExtract = { true };
        boolean[] txDuringStore = { true };
        boolean[] txDuringAssetInsert = { false };
        boolean[] txDuringFileInsert = { false };
        storage.onRead = () -> txDuringRead[0] = tx.isActive();
        storage.onStore = () -> txDuringStore[0] = tx.isActive();
        audioExtract.onExtract = () -> txDuringExtract[0] = tx.isActive();
        assets.onInsert = () -> txDuringAssetInsert[0] = tx.isActive();
        files.onInsert = () -> txDuringFileInsert[0] = tx.isActive();
        AssetDeliverySigner signer = new AssetDeliverySigner() {
            @Override
            public String sign(String projectId, String assetId, String fileId, String ownerUserId, long expires) {
                return "sig";
            }

            @Override
            public boolean verify(String projectId, String assetId, String fileId, String ownerUserId, long expires, String signature) {
                return true;
            }
        };
        AudioExtractCaseImpl txService = new AudioExtractCaseImpl(
                assets, files, objects, currentUser, storage, audioExtract, signer,
                new ObjectMapper(), new FeatureFlagCaseImpl(new FakeFlags(), true, true, true, false), audit(), tx);

        txService.extractAudio("ast_video");

        assertEquals(false, AudioExtractCaseImpl.class
                .getMethod("extractAudio", String.class)
                .isAnnotationPresent(org.springframework.transaction.annotation.Transactional.class));
        assertEquals(false, txDuringRead[0]);
        assertEquals(false, txDuringExtract[0]);
        assertEquals(false, txDuringStore[0]);
        assertEquals(true, txDuringAssetInsert[0]);
        assertEquals(true, txDuringFileInsert[0]);
        assertEquals(1, tx.commits());
    }

    private static AssetEntity asset(String id, String owner, String type, String storageUri) {
        Instant now = Instant.now();
        return new AssetEntity(id, "prj_1", owner, type, "素材", "active", "[]", "{}",
                storageUri, null, null, now, now);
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

        private Runnable onInsert;

        @Override
        public int insert(AssetEntity asset) {
            if (onInsert != null) {
                onInsert.run();
            }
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

    private static final class InMemoryFiles implements AssetFileRepository {
        private final Map<String, List<AssetFileEntity>> byAsset = new HashMap<>();
        private Runnable onInsert;

        @Override
        public List<AssetFileEntity> listByAsset(String assetId) {
            return byAsset.getOrDefault(assetId, List.of());
        }

        @Override
        public int insert(AssetFileEntity file) {
            if (onInsert != null) {
                onInsert.run();
            }
            byAsset.computeIfAbsent(file.getAssetId(), key -> new ArrayList<>()).add(file);
            return 1;
        }
    }

    private static final class InMemoryObjects implements LibraryObjectRepository {
        private final Map<String, LibraryObjectEntity> byHash = new HashMap<>();

        @Override
        public LibraryObjectEntity findByHash(String contentHash) {
            return byHash.get(contentHash);
        }

        @Override
        public LibraryObjectEntity upsertEnsureReady(LibraryObjectEntity object) {
            byHash.put(object.getContentHash(), object);
            return object;
        }

        @Override
        public long countLiveReferences(String contentHash) {
            return 0;
        }

        @Override
        public int markDeleting(String contentHash) {
            return 0;
        }

        @Override
        public int deleteByHashAndUri(String contentHash, String storageUri) {
            return 0;
        }
    }

    private static final class FakeFlags implements FeatureFlagRepository {
        @Override
        public Boolean findOverride(String key) {
            return null;
        }

        @Override
        public FeatureFlagEntity findByKey(String key) {
            return null;
        }

        @Override
        public List<FeatureFlagEntity> listAll() {
            return List.of();
        }

        @Override
        public void upsert(String key, boolean enabled, String updatedBy, Instant now) {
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
        private int stored;
        private int readCalls;
        private Runnable onStore;
        private Runnable onRead;

        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            stored++;
            if (onStore != null) {
                onStore.run();
            }
            try {
                String sha = java.util.HexFormat.of().formatHex(
                        java.security.MessageDigest.getInstance("SHA-256").digest(file.content()));
                return new StoredFile("storage://objects/wav1", sha, file.content().length,
                        file.originalFilename(), file.contentType());
            } catch (java.security.NoSuchAlgorithmException exception) {
                throw new IllegalStateException(exception);
            }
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
            return "wav-bytes".getBytes();
        }
    }
}
