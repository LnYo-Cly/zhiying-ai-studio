package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.VideoPosterPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 生成资产登记：视频资产应抽首帧写 preview 文件并回填 preview_uri；
 * 抽帧失败/未装 ffmpeg 只降级为无海报；Agent 来源打 Agent 域标记。
 */
class GeneratedAssetRegistrarTest {

    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles files = new FakeAssetFiles();
    private final FakeLibraryObjects objects = new FakeLibraryObjects();
    private final FakeStorage storage = new FakeStorage();
    private final FakePoster poster = new FakePoster();

    private static final StorageService.StoredFile VIDEO =
            new StorageService.StoredFile("storage://p1/video/v.mp4", "sha-v", 4096, "v.mp4", "video/mp4");

    private GeneratedAssetRegistrar registrar() {
        return new GeneratedAssetRegistrar(assets, files, objects, storage, poster);
    }

    @Test
    void videoRegistersPosterFrameAsPreviewFile() {
        String assetId = registrar().register("p1", "u1", "video", null, VIDEO);

        assertEquals(1, assets.rows.size());
        AssetEntity asset = assets.rows.get(0);
        assertEquals(assetId, asset.getId());
        assertEquals("video", asset.getType());
        assertEquals("storage://p1/assets/" + assetId + "/preview/poster.jpg", asset.getPreviewUri());
        // original + preview 两条文件行；deliveryUrl 优先取 preview 行供缩略图。
        assertEquals(2, files.rows.size());
        assertEquals("original", files.rows.get(0).getKind());
        assertEquals("preview", files.rows.get(1).getKind());
        assertEquals(asset.getPreviewUri(), files.rows.get(1).getStorageUri());
        assertEquals("image/jpeg", files.rows.get(1).getContentType());
        assertEquals("generated", tagsOf(asset));
    }

    @Test
    void videoKeepsNullPreviewWhenPosterExtractionFails() {
        poster.fail = true;
        String assetId = registrar().register("p1", "u1", "video", null, VIDEO);

        assertEquals(1, assets.rows.size());
        assertNull(assets.rows.get(0).getPreviewUri());
        // 抽帧失败不阻断登记：只留 original 行，启动回填负责补。
        assertEquals(1, files.rows.size());
        assertEquals("original", files.rows.get(0).getKind());
    }

    @Test
    void videoKeepsNullPreviewWhenFfmpegMissing() {
        poster.available = false;
        registrar().register("p1", "u1", "video", null, VIDEO);
        assertNull(assets.rows.get(0).getPreviewUri());
        assertEquals(1, files.rows.size());
    }

    @Test
    void twoArgConstructorSkipsPosterPath() {
        new GeneratedAssetRegistrar(assets, files, objects).register("p1", "u1", "video", null, VIDEO);
        assertNull(assets.rows.get(0).getPreviewUri());
        assertEquals(1, files.rows.size());
    }

    @Test
    void imagePreviewIsTheStoredImage() {
        StorageService.StoredFile image =
                new StorageService.StoredFile("storage://p1/image/i.png", "sha-i", 100, "i.png", "image/png");
        registrar().register("p1", "u1", "image", "n", image);
        assertEquals("storage://p1/image/i.png", assets.rows.get(0).getPreviewUri());
        assertEquals("reference_image", assets.rows.get(0).getType());
        assertEquals(1, files.rows.size());
    }

    @Test
    void audioHasNoPreview() {
        StorageService.StoredFile audio =
                new StorageService.StoredFile("storage://p1/audio/a.mp3", "sha-a", 100, "a.mp3", "audio/mpeg");
        registrar().register("p1", "u1", "audio", null, audio);
        assertNull(assets.rows.get(0).getPreviewUri());
        assertEquals("audio", assets.rows.get(0).getType());
    }

    @Test
    void agentOriginMarksAssetAsAgentScoped() {
        registrar().register("p1", "u1", "video", null, VIDEO, GeneratedAssetRegistrar.Origin.AGENT);
        AssetEntity asset = assets.rows.get(0);
        assertTrue(asset.getTags().contains("agent"), "tags: " + asset.getTags());
        assertTrue(asset.getTags().contains("generated"), "tags: " + asset.getTags());
        assertTrue(asset.getMetadata().contains("agent_generation"), "metadata: " + asset.getMetadata());
    }

    @Test
    void composerOriginKeepsGeneratedOnlyClassification() {
        registrar().register("p1", "u1", "video", null, VIDEO, GeneratedAssetRegistrar.Origin.COMPOSER);
        AssetEntity asset = assets.rows.get(0);
        assertEquals("generated", tagsOf(asset));
        assertTrue(asset.getMetadata().contains("composer_generation"), "metadata: " + asset.getMetadata());
    }

    @Test
    void blankOwnerOrProjectReturnsNull() {
        assertNull(registrar().register(" ", "u1", "video", null, VIDEO));
        assertNull(registrar().register("p1", null, "video", null, VIDEO));
        assertNull(registrar().register("p1", "u1", "video", null,
                new StorageService.StoredFile(" ", "s", 1, "f", "video/mp4")));
        assertEquals(0, assets.rows.size());
    }

    private static String tagsOf(AssetEntity asset) {
        return asset.getTags().replace("[", "").replace("]", "").replace("\"", "");
    }

    private static final class FakePoster implements VideoPosterPort {
        boolean available = true;
        boolean fail;

        public boolean available() { return available; }

        public byte[] extractFirstFrame(byte[] videoBytes) throws Exception {
            if (fail) throw new IllegalStateException("ffmpeg exploded");
            return new byte[]{1, 2, 3};
        }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            return new StoredFile(
                    "storage://" + projectId + "/assets/" + assetId + "/" + kind + "/" + file.originalFilename(),
                    "sha-" + kind, file.content().length, file.originalFilename(), file.contentType());
        }

        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        public StoredContent read(String storageUri) {
            return new StoredContent(new byte[]{9, 9}, "video/mp4");
        }

        public void delete(String storageUri) {
        }
    }

    private static final class FakeAssets implements AssetRepository {
        final List<AssetEntity> rows = new ArrayList<>();

        public List<AssetEntity> listByProject(String projectId, String ownerUserId) { return rows; }
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) { return null; }
        public int insert(AssetEntity asset) { rows.add(asset); return 1; }
        public int updateOwned(AssetEntity asset) { return 1; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        final List<AssetFileEntity> rows = new ArrayList<>();

        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }
}
