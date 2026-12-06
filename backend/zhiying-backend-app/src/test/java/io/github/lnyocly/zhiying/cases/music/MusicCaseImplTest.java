package io.github.lnyocly.zhiying.cases.music;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.music.dto.MusicTaskResponseDTO;
import io.github.lnyocly.zhiying.api.music.dto.SunoMusicRequestDTO;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.music.adapter.port.MusicGenerationPort;
import io.github.lnyocly.zhiying.domain.music.adapter.repository.MusicTaskRepository;
import io.github.lnyocly.zhiying.domain.music.model.MusicTask;
import io.github.lnyocly.zhiying.domain.music.model.MusicTaskStatus;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** BGM 链路：submit 拿渠道任务号入库 → executor 轮询到终态 → 转存注册资产。 */
class MusicCaseImplTest {

    private final FakeMusicPort music = new FakeMusicPort();
    private final InMemoryTasks tasks = new InMemoryTasks();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles assetFiles = new FakeAssetFiles();
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private MusicCaseImpl service;

    @BeforeEach
    void setUp() {
        when(projects.findRole("p1", "user-1")).thenReturn(ProjectRepository.ROLE_OWNER);
        service = new MusicCaseImpl(tasks, music, storage,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                () -> "user-1",
                new ProjectAccessGuard(projects, () -> "user-1"));
        service.pollIntervalMs = 20;
    }

    @AfterEach
    void tearDown() {
        service.shutdown();
    }

    @Test
    void submitPollsToSuccessAndRegistersAsset() {
        music.pollScript.add(new MusicGenerationPort.MusicTaskSnapshot("running", null, null));
        music.pollScript.add(new MusicGenerationPort.MusicTaskSnapshot("success", "https://cdn.example/song.mp3", null));

        MusicTaskResponseDTO response = service.submit(request("轻快的城市晨间 BGM"));

        assertEquals("queued", response.status());
        assertEquals("suno-1", tasks.latest.get(response.taskId()).providerTaskId());
        assertEquals("轻快的城市晨间 BGM", music.lastSubmission.prompt());
        assertEquals("pop", music.lastSubmission.tags());

        MusicTask done = awaitTerminal(response.taskId());
        assertEquals(MusicTaskStatus.SUCCEEDED, done.status());
        assertEquals("storage://p1/audio/song.mp3", done.resultAudioUri());
        assertNotNull(done.assetId());
        assertEquals(1, assets.rows.size());
        assertEquals("p1", assets.rows.get(0).getProjectId());
        assertEquals("audio", assets.rows.get(0).getType());
        assertEquals("https://cdn.example/song.mp3", storage.lastUrl);
    }

    @Test
    void providerFailureMarksTaskFailed() {
        music.pollScript.add(new MusicGenerationPort.MusicTaskSnapshot("failed", null, "insufficient credits"));

        MusicTaskResponseDTO response = service.submit(request("悲伤钢琴曲"));

        MusicTask done = awaitTerminal(response.taskId());
        assertEquals(MusicTaskStatus.FAILED, done.status());
        assertEquals("music_generation_failed", done.errorCode());
        assertEquals("insufficient credits", done.errorMessage());
    }

    @Test
    void submitRejectsEmptyCreativeInput() {
        SunoMusicRequestDTO empty = new SunoMusicRequestDTO("p1", " ", null, null, null, null, null, null);
        assertThrows(ApiProblem.class, () -> service.submit(empty));
    }

    @Test
    void channelSubmitFailureSurfacesApiProblemWithoutTask() {
        music.failSubmit = true;
        assertThrows(ApiProblem.class, () -> service.submit(new SunoMusicRequestDTO(
                "p1", "x", null, null, null, null, null, null)));
        assertEquals(0, tasks.latest.size());
    }

    @Test
    void getRejectsOtherUsersTask() {
        MusicTaskResponseDTO created = service.submit(new SunoMusicRequestDTO(
                "p1", "x", null, null, null, null, null, null));
        MusicCaseImpl other = new MusicCaseImpl(tasks, music, storage,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                () -> "user-2",
                new ProjectAccessGuard(projects, () -> "user-2"));
        assertThrows(ApiProblem.class, () -> other.get(created.taskId()));
    }

    @Test
    void submitRejectsNonMemberAndViewerBeforeCallingProvider() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(ProjectRepository.ROLE_VIEWER);
        MusicCaseImpl outsider = new MusicCaseImpl(tasks, music, storage,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                () -> "outsider",
                new ProjectAccessGuard(projects, () -> "outsider"));
        MusicCaseImpl viewer = new MusicCaseImpl(tasks, music, storage,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                () -> "viewer-1",
                new ProjectAccessGuard(projects, () -> "viewer-1"));

        ApiProblem notFound = assertThrows(ApiProblem.class, () -> outsider.submit(request("未授权 BGM")));
        assertEquals(HttpStatus.NOT_FOUND, notFound.status());
        ApiProblem forbidden = assertThrows(ApiProblem.class, () -> viewer.submit(request("只读协作者 BGM")));
        assertEquals(HttpStatus.FORBIDDEN, forbidden.status());
        assertEquals(null, music.lastSubmission, "鉴权失败前不得调用上游 Suno 渠道");
        assertEquals(0, tasks.latest.size());
    }

    @Test
    void concurrentMusicTasksPollSimultaneouslyOnVirtualThreads() throws Exception {
        CountDownLatch bothPolling = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        music.onPoll = () -> {
            assertTrue(Thread.currentThread().isVirtual(), "music polling should run on a JDK 25 virtual thread");
            bothPolling.countDown();
            try {
                release.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        };
        music.pollScript.add(new MusicGenerationPort.MusicTaskSnapshot("success", "https://cdn.example/a.mp3", null));
        music.pollScript.add(new MusicGenerationPort.MusicTaskSnapshot("success", "https://cdn.example/b.mp3", null));

        MusicTaskResponseDTO first = service.submit(request("片头主题曲"));
        MusicTaskResponseDTO second = service.submit(request("悬疑转场配乐"));

        assertTrue(bothPolling.await(5, TimeUnit.SECONDS), "second BGM poll must not be blocked by first task");
        release.countDown();

        assertEquals(MusicTaskStatus.SUCCEEDED, awaitTerminal(first.taskId()).status());
        assertEquals(MusicTaskStatus.SUCCEEDED, awaitTerminal(second.taskId()).status());
    }

    private static SunoMusicRequestDTO request(String prompt) {
        return new SunoMusicRequestDTO("p1", prompt, "pop", null, null, null, null, null);
    }

    private MusicTask awaitTerminal(String taskId) {
        for (int i = 0; i < 500; i++) {
            MusicTask task = tasks.latest.get(taskId);
            if (task != null && (task.status() == MusicTaskStatus.SUCCEEDED
                    || task.status() == MusicTaskStatus.FAILED)) {
                return task;
            }
            try {
                Thread.sleep(10);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }
        throw new IllegalStateException("task did not reach terminal status: " + taskId);
    }

    private static final class FakeMusicPort implements MusicGenerationPort {
        private MusicSubmission lastSubmission;
        private boolean failSubmit;
        private volatile Runnable onPoll;
        private final Queue<MusicTaskSnapshot> pollScript = new ConcurrentLinkedQueue<>();

        public boolean isConfigured() { return true; }

        public String submit(MusicSubmission submission, String userId) {
            if (failSubmit) throw new IllegalStateException("suno channel down");
            this.lastSubmission = submission;
            return "suno-1";
        }

        public MusicTaskSnapshot poll(String providerTaskId, String userId) {
            if (onPoll != null) onPoll.run();
            MusicTaskSnapshot next = pollScript.poll();
            return next == null ? new MusicTaskSnapshot("running", null, null) : next;
        }
    }

    private static final class InMemoryTasks implements MusicTaskRepository {
        final Map<String, MusicTask> latest = new ConcurrentHashMap<>();
        public MusicTask save(MusicTask task) {
            latest.put(task.taskId(), task);
            return task;
        }
        public Optional<MusicTask> findById(String taskId) {
            return Optional.ofNullable(latest.get(taskId));
        }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        private String lastUrl;
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            this.lastUrl = sourceUrl;
            return new StoredFile("storage://" + projectId + "/" + kind + "/song.mp3", "sha-m", 4096, "song.mp3", "audio/mpeg");
        }
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }
        public StoredContent read(String storageUri) { throw new UnsupportedOperationException(); }
        public void delete(String storageUri) { }
    }

    private static final class FakeAssets implements AssetRepository {
        private final List<AssetEntity> rows = new CopyOnWriteArrayList<>();
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) { return rows; }
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) { return null; }
        public AssetEntity findByProject(String projectId, String assetId) { return null; }
        public int insert(AssetEntity asset) { rows.add(asset); return 1; }
        public int updateOwned(AssetEntity asset) { return 1; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        private final List<AssetFileEntity> rows = new CopyOnWriteArrayList<>();
        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }
}
