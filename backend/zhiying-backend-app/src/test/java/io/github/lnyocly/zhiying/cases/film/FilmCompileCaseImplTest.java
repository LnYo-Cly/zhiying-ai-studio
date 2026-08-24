package io.github.lnyocly.zhiying.cases.film;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.film.dto.FilmCompileRequestDTO;
import io.github.lnyocly.zhiying.api.film.dto.FilmCompileStatusResponseDTO;
import io.github.lnyocly.zhiying.domain.film.adapter.port.VideoCompilePort;
import io.github.lnyocly.zhiying.domain.film.adapter.repository.FilmCompileTaskRepository;
import io.github.lnyocly.zhiying.domain.film.model.FilmCompileStatus;
import io.github.lnyocly.zhiying.domain.film.model.FilmCompileTask;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FilmCompileCaseImplTest {

    private final InMemoryTasks tasks = new InMemoryTasks();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles files = new FakeAssetFiles();
    private final FakeCompilePort compiler = new FakeCompilePort();
    private final FilmCompileCaseImpl filmCompile = new FilmCompileCaseImpl(
            tasks, compiler, storage, assets, (CurrentUserPort) () -> "u1",
            new GeneratedAssetRegistrar(assets, files));

    @Test
    void submitAdvancesQueuedRunningSucceededAndStoresResult() throws Exception {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        assets.add("ast_2", "video", "rustfs://p/ast_2.mp4");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());
        storage.files.put("rustfs://p/ast_2.mp4", "two".getBytes());

        FilmCompileStatusResponseDTO response = filmCompile.create(request("ast_1", "ast_2"));
        assertEquals("queued", response.status());

        FilmCompileTask done = awaitTerminal(response.taskId());
        assertEquals(FilmCompileStatus.SUCCEEDED, done.status());
        assertEquals(List.of("queued", "running", "succeeded"), tasks.transitions(response.taskId()));
        assertTrue(done.resultVideoUri().startsWith("rustfs://film/"));
        // 成片登记为项目资产：resultAssetId 指向 video 类型资产行，指向合成产物 URI
        assertNotNull(done.resultAssetId());
        AssetEntity registered = assets.inserted.stream()
                .filter(asset -> done.resultAssetId().equals(asset.getId())).findFirst().orElse(null);
        assertNotNull(registered);
        assertEquals("video", registered.getType());
        assertEquals(done.resultVideoUri(), registered.getStorageUri());
        assertEquals("fake-film", new String(storage.files.get(done.resultVideoUri())));
        // 响应 DTO 同样返回 assetId
        assertEquals(done.resultAssetId(), filmCompile.get(response.taskId()).resultAssetId());
        // 提交时的两个镜头字节都落过临时目录（fake 编译端口拿到两个片段）
        assertEquals(2, compiler.lastClips.size());
        // 临时目录已清理
        assertFalse(Files.exists(compiler.lastWorkDir));
    }

    @Test
    void ffmpegUnavailableFailsTaskWithoutThrowing() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());
        compiler.available = false;

        FilmCompileStatusResponseDTO response = filmCompile.create(request("ast_1"));
        FilmCompileTask done = awaitTerminal(response.taskId());
        assertEquals(FilmCompileStatus.FAILED, done.status());
        assertEquals("ffmpeg_unavailable", done.errorCode());
        assertNull(done.resultAssetId());
        assertEquals(0, assets.inserted.size());
    }

    @Test
    void unknownAssetRejectsWithApiProblem() {
        ApiProblem problem = assertThrows(ApiProblem.class, () -> filmCompile.create(request("ast_missing")));
        assertEquals("film_asset_not_found", problem.code());
    }

    @Test
    void nonVideoAssetRejected() {
        assets.add("ast_img", "reference_image", "rustfs://p/ast_img.png");
        ApiProblem problem = assertThrows(ApiProblem.class, () -> filmCompile.create(request("ast_img")));
        assertEquals("film_asset_not_video", problem.code());
    }

    @Test
    void getHidesTasksOfOtherUsers() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());
        FilmCompileStatusResponseDTO response = filmCompile.create(request("ast_1"));
        awaitTerminal(response.taskId());
        assertEquals("succeeded", filmCompile.get(response.taskId()).status());
        tasks.latest.put("film_other", new FilmCompileTask("film_other", "p1", "u2",
                FilmCompileStatus.SUCCEEDED, null, null, null, null, Instant.now(), Instant.now()));
        assertThrows(ApiProblem.class, () -> filmCompile.get("film_other"));
    }

    private static FilmCompileRequestDTO request(String... assetIds) {
        List<FilmCompileRequestDTO.Shot> shots = new ArrayList<>();
        for (String assetId : assetIds) {
            shots.add(new FilmCompileRequestDTO.Shot(assetId, "cut", null));
        }
        return new FilmCompileRequestDTO("p1", shots);
    }

    private FilmCompileTask awaitTerminal(String taskId) {
        for (int i = 0; i < 250; i++) {
            FilmCompileTask task = tasks.latest.get(taskId);
            if (task != null && (task.status() == FilmCompileStatus.SUCCEEDED
                    || task.status() == FilmCompileStatus.FAILED)) {
                return task;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }
        throw new IllegalStateException("task did not reach terminal status: " + taskId);
    }

    private static class InMemoryTasks implements FilmCompileTaskRepository {
        final Map<String, FilmCompileTask> latest = new ConcurrentHashMap<>();
        final Map<String, List<String>> recorded = new ConcurrentHashMap<>();

        @Override
        public FilmCompileTask save(FilmCompileTask task) {
            latest.put(task.taskId(), task);
            recorded.computeIfAbsent(task.taskId(), k -> new CopyOnWriteArrayList<>())
                    .add(task.status().value());
            return task;
        }

        @Override
        public Optional<FilmCompileTask> findById(String taskId) {
            return Optional.ofNullable(latest.get(taskId));
        }

        List<String> transitions(String taskId) {
            return recorded.get(taskId);
        }
    }

    private static class FakeStorage implements StorageService {
        final Map<String, byte[]> files = new ConcurrentHashMap<>();

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            String uri = "rustfs://" + kind + "/" + assetId + ".mp4";
            files.put(uri, file.content());
            return new StoredFile(uri, null, file.content().length,
                    file.originalFilename(), file.contentType());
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
            byte[] content = files.get(storageUri);
            if (content == null) {
                throw new IllegalArgumentException("not stored: " + storageUri);
            }
            return new StoredContent(content, "video/mp4");
        }
    }

    private static class FakeAssets implements AssetRepository {
        final Map<String, AssetEntity> owned = new ConcurrentHashMap<>();
        final List<AssetEntity> inserted = new CopyOnWriteArrayList<>();

        void add(String assetId, String type, String storageUri) {
            owned.put(assetId, new AssetEntity(assetId, "p1", "u1", type, "n", "active",
                    "[]", "{}", storageUri, null, null, Instant.now(), Instant.now()));
        }

        @Override
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
            return List.of();
        }

        @Override
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
            return owned.get(assetId);
        }

        @Override
        public int insert(AssetEntity asset) {
            inserted.add(asset);
            owned.put(asset.getId(), asset);
            return 1;
        }

        @Override
        public int updateOwned(AssetEntity asset) {
            return 0;
        }

        @Override
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) {
            return 0;
        }
    }

    private static class FakeAssetFiles implements AssetFileRepository {
        final List<AssetFileEntity> inserted = new CopyOnWriteArrayList<>();

        @Override
        public List<AssetFileEntity> listByAsset(String assetId) {
            return List.of();
        }

        @Override
        public int insert(AssetFileEntity file) {
            inserted.add(file);
            return 1;
        }
    }

    private static class FakeCompilePort implements VideoCompilePort {
        volatile boolean available = true;
        volatile Path lastWorkDir;
        volatile List<CompileClip> lastClips = List.of();

        @Override
        public boolean ffmpegAvailable() {
            return available;
        }

        @Override
        public Path compile(List<CompileClip> clips, Path workDir) throws Exception {
            lastWorkDir = workDir;
            lastClips = List.copyOf(clips);
            Path output = workDir.resolve("compile_out.mp4");
            Files.write(output, "fake-film".getBytes());
            return output;
        }
    }
}
