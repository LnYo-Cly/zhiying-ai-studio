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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 视频海报帧回填：preview_uri 为空的视频资产补 preview 文件行 + preview_uri；
 * 幂等（重跑不再处理已补行）；单行失败不拖垮整批。
 */
class VideoPosterBackfillTest {

    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles files = new FakeAssetFiles();
    private final FakeStorage storage = new FakeStorage();
    private final FakePoster poster = new FakePoster();

    private final FakeLibraryObjects objects = new FakeLibraryObjects();

    private VideoPosterBackfill backfill() {
        return new VideoPosterBackfill(assets, files, objects, storage, poster);
    }

    private static AssetEntity videoAsset(String id, String previewUri) {
        return new AssetEntity(id, "p1", "u1", "video", "v", "active", "[]", "{}",
                "storage://p1/video/" + id + ".mp4", previewUri, null, Instant.now(), Instant.now());
    }

    @Test
    void backfillsMissingPosterAndStaysIdempotent() {
        assets.rows.add(videoAsset("a1", null));
        assets.rows.add(videoAsset("a2", null));

        assertEquals(2, backfill().backfill());

        AssetEntity first = assets.rows.get(0);
        assertNotNull(first.getPreviewUri());
        assertTrue(first.getPreviewUri().contains("/preview/"), "previewUri: " + first.getPreviewUri());
        assertEquals(2, files.rows.size());
        assertEquals("preview", files.rows.get(0).getKind());
        assertEquals("a1", files.rows.get(0).getAssetId());

        // 幂等：preview_uri 已写 → 重跑 0 处理、不新增文件行。
        assertEquals(0, backfill().backfill());
        assertEquals(2, files.rows.size());
    }

    @Test
    void skipsAssetsThatAlreadyHavePreview() {
        assets.rows.add(videoAsset("has", "storage://p1/existing.jpg"));
        assertEquals(0, backfill().backfill());
        assertEquals(0, files.rows.size());
    }

    @Test
    void singleFailureDoesNotBlockOthers() {
        assets.rows.add(videoAsset("bad", null));
        assets.rows.add(videoAsset("ok", null));
        storage.failReadOn = "storage://p1/video/bad.mp4";

        assertEquals(1, backfill().backfill());
        assertNull(assets.rows.get(0).getPreviewUri());
        assertNotNull(assets.rows.get(1).getPreviewUri());
        assertEquals(1, files.rows.size());
    }

    @Test
    void ffmpegMissingSkipsEverything() {
        poster.available = false;
        assets.rows.add(videoAsset("a1", null));
        assertEquals(0, backfill().backfill());
        assertNull(assets.rows.get(0).getPreviewUri());
    }

    private static final class FakePoster implements VideoPosterPort {
        boolean available = true;

        public boolean available() { return available; }

        public byte[] extractFirstFrame(byte[] videoBytes) {
            return new byte[]{7, 7, 7};
        }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        String failReadOn;

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            return new StoredFile(
                    "storage://" + projectId + "/assets/" + assetId + "/" + kind + "/poster.jpg",
                    "sha", file.content().length, "poster.jpg", "image/jpeg");
        }

        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        public StoredContent read(String storageUri) {
            if (storageUri.equals(failReadOn)) {
                throw new IllegalStateException("object gone");
            }
            return new StoredContent(new byte[]{1}, "video/mp4");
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

        @Override
        public List<AssetEntity> listVideoMissingPreview(int limit) {
            return rows.stream()
                    .filter(row -> "video".equals(row.getType()) && row.getPreviewUri() == null)
                    .limit(limit)
                    .toList();
        }

        @Override
        public int updatePreviewUriIfAbsent(String assetId, String previewUri, Instant updatedAt) {
            for (AssetEntity row : rows) {
                if (row.getId().equals(assetId) && row.getPreviewUri() == null) {
                    row.setPreviewUri(previewUri);
                    row.setUpdatedAt(updatedAt);
                    return 1;
                }
            }
            return 0;
        }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        final List<AssetFileEntity> rows = new ArrayList<>();

        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }
}
