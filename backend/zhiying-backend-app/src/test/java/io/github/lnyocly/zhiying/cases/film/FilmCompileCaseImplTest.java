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
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FilmCompileCaseImplTest {

    /** 终态先于 finally 清理到达：轮询等待临时目录消失的上限与间隔。 */
    private static final int CLEANUP_POLL_ROUNDS = 50;
    private static final long CLEANUP_POLL_INTERVAL_MS = 20L;

    /** 协作 P0：合成入口走 guard 校验，测试里恒为 owner。 */
    private static final class AlwaysOwnerProjects implements ProjectRepository {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }
        public int insert(ProjectEntity project) { return 1; }
        public int updateOwned(ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
        public String findRole(String projectId, String userId) { return ROLE_OWNER; }
    }

    private final InMemoryTasks tasks = new InMemoryTasks();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles files = new FakeAssetFiles();
    private final FakeCompilePort compiler = new FakeCompilePort();
    private final FilmCompileCaseImpl filmCompile = new FilmCompileCaseImpl(
            tasks, compiler, storage, assets, (CurrentUserPort) () -> "u1",
            new GeneratedAssetRegistrar(assets, files, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
            new ProjectAccessGuard(new AlwaysOwnerProjects(), () -> "u1"));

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
        // 未指定画幅回落 16:9、无 BGM
        assertEquals("16:9", compiler.lastOptions.aspectRatio());
        assertNull(compiler.lastOptions.bgm());
        assertNull(compiler.lastClips.get(0).audio());
        // 临时目录已清理（终态先于 finally 清理到达，短暂轮询）
        for (int round = 0; round < CLEANUP_POLL_ROUNDS && Files.exists(compiler.lastWorkDir); round++) {
            Thread.sleep(CLEANUP_POLL_INTERVAL_MS);
        }
        assertFalse(Files.exists(compiler.lastWorkDir));
    }

    @Test
    void aspectRatioDubbingAndBgmFlowToCompilePort() throws Exception {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        assets.add("ast_dub", "audio", "rustfs://p/ast_dub.mp3");
        assets.add("ast_bgm", "audio", "rustfs://p/ast_bgm.mp3");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());
        storage.files.put("rustfs://p/ast_dub.mp3", "dub".getBytes());
        storage.files.put("rustfs://p/ast_bgm.mp3", "bgm".getBytes());

        FilmCompileStatusResponseDTO response = filmCompile.create(new FilmCompileRequestDTO(
                "p1",
                List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", null, "ast_dub")),
                "9:16",
                "ast_bgm"));
        assertEquals(FilmCompileStatus.SUCCEEDED, awaitTerminal(response.taskId()).status());

        assertEquals("9:16", compiler.lastOptions.aspectRatio());
        // 字节内容在 compile 调用内捕获，避免与 run() 的临时目录清理竞态
        assertEquals("bgm", compiler.lastBgmContent);
        assertEquals(List.of("dub"), compiler.lastClipAudios);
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
    void nonAudioDubbingOrBgmRejected() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        assets.add("ast_img", "reference_image", "rustfs://p/ast_img.png");
        // 镜配音素材不是 audio
        ApiProblem dub = assertThrows(ApiProblem.class, () -> filmCompile.create(new FilmCompileRequestDTO(
                "p1", List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", null, "ast_img")), null, null)));
        assertEquals("film_asset_not_audio", dub.code());
        // BGM 素材不是 audio
        ApiProblem bgm = assertThrows(ApiProblem.class, () -> filmCompile.create(new FilmCompileRequestDTO(
                "p1", List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", null, null)), null, "ast_1")));
        assertEquals("film_asset_not_audio", bgm.code());
    }

    @Test
    void invalidAspectRatioRejected() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        ApiProblem problem = assertThrows(ApiProblem.class, () -> filmCompile.create(new FilmCompileRequestDTO(
                "p1", List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", null, null)), "21:9", null)));
        assertEquals("film_compile_invalid", problem.code());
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

    @Test
    void downloadsDistinctAssetsConcurrentlyOnVirtualThreadsAndDeduplicatesSharedAssets() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        assets.add("ast_2", "video", "rustfs://p/ast_2.mp4");
        assets.add("ast_3", "video", "rustfs://p/ast_3.mp4");
        assets.add("ast_dub", "audio", "rustfs://p/ast_dub.mp3");
        assets.add("ast_bgm", "audio", "rustfs://p/ast_bgm.mp3");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());
        storage.files.put("rustfs://p/ast_2.mp4", "two".getBytes());
        storage.files.put("rustfs://p/ast_3.mp4", "three".getBytes());
        storage.files.put("rustfs://p/ast_dub.mp3", "dub".getBytes());
        storage.files.put("rustfs://p/ast_bgm.mp3", "bgm".getBytes());

        CountDownLatch overlap = new CountDownLatch(2);
        AtomicInteger inFlight = new AtomicInteger();
        AtomicInteger maxInFlight = new AtomicInteger();
        AtomicBoolean sawVirtualThread = new AtomicBoolean();
        storage.onRead = () -> {
            if (Thread.currentThread().isVirtual()) {
                sawVirtualThread.set(true);
            }
            int active = inFlight.incrementAndGet();
            maxInFlight.accumulateAndGet(active, Math::max);
            overlap.countDown();
            try {
                overlap.await(2, TimeUnit.SECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                inFlight.decrementAndGet();
            }
        };

        FilmCompileStatusResponseDTO response = filmCompile.create(new FilmCompileRequestDTO(
                "p1",
                List.of(
                        new FilmCompileRequestDTO.Shot("ast_1", "cut", null, "ast_dub"),
                        new FilmCompileRequestDTO.Shot("ast_2", "dissolve", 4.0, null),
                        new FilmCompileRequestDTO.Shot("ast_3", "cut", null, "ast_dub"),
                        new FilmCompileRequestDTO.Shot("ast_1", "cut", null, null)),
                "16:9",
                "ast_bgm"));
        FilmCompileTask done = awaitTerminal(response.taskId());

        assertEquals(FilmCompileStatus.SUCCEEDED, done.status());
        assertTrue(sawVirtualThread.get(), "multi-asset downloads should run on JDK 25 virtual threads");
        assertTrue(maxInFlight.get() >= 2, "distinct assets should download concurrently, maxInFlight=" + maxInFlight.get());
        assertEquals(5, assets.findProjectCalls.get(), "reused assetIds should only hit AssetRepository once each");
        assertEquals(5, storage.readCalls.get(), "reused storage URIs should only download once each");
        assertEquals(List.of("one", "two", "three", "one"), compiler.lastClipContents);
        assertEquals(List.of("dub", "", "dub", ""), compiler.lastClipAudios.stream().map(a -> a == null ? "" : a).toList());
        assertEquals("bgm", compiler.lastBgmContent);
    }

    @Test
    void downloadFailureFailsTaskWithoutHanging() {
        assets.add("ast_1", "video", "rustfs://p/ast_1.mp4");
        assets.add("ast_missing_blob", "video", "rustfs://p/missing.mp4");
        storage.files.put("rustfs://p/ast_1.mp4", "one".getBytes());

        FilmCompileStatusResponseDTO response = filmCompile.create(request("ast_1", "ast_missing_blob"));
        FilmCompileTask done = awaitTerminal(response.taskId());

        assertEquals(FilmCompileStatus.FAILED, done.status());
        assertEquals("film_compile_failed", done.errorCode());
        assertTrue(done.errorMessage().contains("not stored"), done.errorMessage());
    }

    @Test
    void collaboratorEditorCompilesTeammatesProjectAssetsAndRejectsCrossProjectAssets() {
        assets.add("ast_owner_vid", "video", "rustfs://p/owner_vid.mp4");
        assets.add("ast_owner_bgm", "audio", "rustfs://p/owner_bgm.mp3");
        assets.owned.put("ast_foreign", new AssetEntity("ast_foreign", "p_other", "u2", "video", "n", "active",
                "[]", "{}", "rustfs://other/v.mp4", null, null, Instant.now(), Instant.now()));
        storage.files.put("rustfs://p/owner_vid.mp4", "owner-v".getBytes());
        storage.files.put("rustfs://p/owner_bgm.mp3", "owner-b".getBytes());

        FilmCompileCaseImpl editorCompile = new FilmCompileCaseImpl(
                tasks, compiler, storage, assets, (CurrentUserPort) () -> "u2",
                new GeneratedAssetRegistrar(assets, files, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                new ProjectAccessGuard(new AlwaysOwnerProjects(), () -> "u2"));

        FilmCompileStatusResponseDTO response = editorCompile.create(new FilmCompileRequestDTO(
                "p1", List.of(new FilmCompileRequestDTO.Shot("ast_owner_vid", "cut", null, null)),
                "16:9", "ast_owner_bgm"));
        assertEquals(FilmCompileStatus.SUCCEEDED, awaitTerminal(response.taskId()).status());

        ApiProblem crossProject = assertThrows(ApiProblem.class, () -> editorCompile.create(request("ast_foreign")));
        assertEquals("film_asset_not_found", crossProject.code());
    }

    @Test
    void nullShotOrNonFiniteDurationRejectedWithUnprocessableEntity() {
        List<FilmCompileRequestDTO.Shot> nullShotList = new ArrayList<>();
        nullShotList.add(null);
        ApiProblem nullShot = assertThrows(ApiProblem.class, () -> filmCompile.create(
                new FilmCompileRequestDTO("p1", nullShotList, null, null)));
        assertEquals("film_compile_invalid", nullShot.code());

        ApiProblem nanDuration = assertThrows(ApiProblem.class, () -> filmCompile.create(
                new FilmCompileRequestDTO("p1",
                        List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", Double.NaN, null)), null, null)));
        assertEquals("film_compile_invalid", nanDuration.code());

        ApiProblem infDuration = assertThrows(ApiProblem.class, () -> filmCompile.create(
                new FilmCompileRequestDTO("p1",
                        List.of(new FilmCompileRequestDTO.Shot("ast_1", "cut", Double.POSITIVE_INFINITY, null)),
                        null, null)));
        assertEquals("film_compile_invalid", infDuration.code());
    }

    private static FilmCompileRequestDTO request(String... assetIds) {
        List<FilmCompileRequestDTO.Shot> shots = new ArrayList<>();
        for (String assetId : assetIds) {
            shots.add(new FilmCompileRequestDTO.Shot(assetId, "cut", null, null));
        }
        return new FilmCompileRequestDTO("p1", shots, null, null);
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

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        final Map<String, byte[]> files = new ConcurrentHashMap<>();
        final AtomicInteger readCalls = new AtomicInteger();
        volatile Runnable onRead;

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
            readCalls.incrementAndGet();
            Runnable hook = onRead;
            if (hook != null) {
                hook.run();
            }
            byte[] content = files.get(storageUri);
            if (content == null) {
                throw new IllegalArgumentException("not stored: " + storageUri);
            }
            return new StoredContent(content, "video/mp4");
        }

        @Override
        public void delete(String storageUri) {
            files.remove(storageUri);
        }
    }

    private static class FakeAssets implements AssetRepository {
        final Map<String, AssetEntity> owned = new ConcurrentHashMap<>();
        final List<AssetEntity> inserted = new CopyOnWriteArrayList<>();
        final AtomicInteger findProjectCalls = new AtomicInteger();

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
            AssetEntity entity = owned.get(assetId);
            return entity != null && projectId.equals(entity.getProjectId())
                    && ownerUserId.equals(entity.getOwnerUserId()) ? entity : null;
        }

        @Override
        public AssetEntity findByProject(String projectId, String assetId) {
            findProjectCalls.incrementAndGet();
            AssetEntity entity = owned.get(assetId);
            return entity != null && projectId.equals(entity.getProjectId()) ? entity : null;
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
        volatile CompileOptions lastOptions = CompileOptions.defaults();
        volatile String lastBgmContent;
        volatile List<String> lastClipContents = List.of();
        volatile List<String> lastClipAudios = List.of();

        @Override
        public boolean ffmpegAvailable() {
            return available;
        }

        @Override
        public Path compile(List<CompileClip> clips, Path workDir, CompileOptions options) throws Exception {
            lastWorkDir = workDir;
            lastClips = List.copyOf(clips);
            lastOptions = options;
            lastBgmContent = options.bgm() == null ? null : Files.readString(options.bgm());
            List<String> contents = new ArrayList<>();
            List<String> audios = new ArrayList<>();
            for (CompileClip clip : clips) {
                contents.add(Files.readString(clip.input()));
                audios.add(clip.audio() == null ? null : Files.readString(clip.audio()));
            }
            lastClipContents = contents;
            lastClipAudios = audios;
            Path output = workDir.resolve("compile_out.mp4");
            Files.write(output, "fake-film".getBytes());
            return output;
        }
    }
}
