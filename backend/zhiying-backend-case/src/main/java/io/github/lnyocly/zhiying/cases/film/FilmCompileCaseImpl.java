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
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;

/**
 * 成片合成：提交即入任务表并异步执行（单线程 executor，避免并发合成打满 CPU）。
 * 逐镜从存储取视频字节落临时目录，交给 {@link VideoCompilePort} 合成后回存，
 * 成功失败都清理临时目录。ffmpeg 不可用落任务 failed（ffmpeg_unavailable），HTTP 不抛错。
 */
@Service
public class FilmCompileCaseImpl implements IFilmCompileCase {

    private static final Logger log = LoggerFactory.getLogger(FilmCompileCaseImpl.class);
    private static final Set<String> TRANSITIONS = Set.of("cut", "dissolve");
    private static final Set<String> ASPECT_RATIOS = Set.of("16:9", "9:16", "1:1", "4:3", "3:4");
    private static final int MAX_CONCURRENT_DOWNLOADS = 4;

    private final FilmCompileTaskRepository tasks;
    private final VideoCompilePort compiler;
    private final StorageService storage;
    private final AssetRepository assets;
    private final CurrentUserPort currentUser;
    private final GeneratedAssetRegistrar assetRegistrar;
    private final io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard;

    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "film-compile");
        thread.setDaemon(true);
        return thread;
    });

    public FilmCompileCaseImpl(
            FilmCompileTaskRepository tasks,
            VideoCompilePort compiler,
            StorageService storage,
            AssetRepository assets,
            CurrentUserPort currentUser,
            GeneratedAssetRegistrar assetRegistrar,
            io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard
    ) {
        this.tasks = tasks;
        this.compiler = compiler;
        this.storage = storage;
        this.assets = assets;
        this.currentUser = currentUser;
        this.assetRegistrar = assetRegistrar;
        this.accessGuard = accessGuard;
    }

    @Override
    public FilmCompileStatusResponseDTO create(FilmCompileRequestDTO request) {
        validate(request);
        accessGuard.requireAccess(request.projectId(),
                io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository.ROLE_EDITOR);
        String userId = currentUser.userId();
        Map<String, AssetEntity> assetCache = new HashMap<>();
        List<CompileEntry> entries = new ArrayList<>(request.shots().size());
        for (FilmCompileRequestDTO.Shot shot : request.shots()) {
            entries.add(new CompileEntry(
                    resolveVideoUri(request.projectId(), shot.assetId(), assetCache),
                    normalizeTransition(shot.transition()),
                    shot.durationSeconds(),
                    shot.audioAssetId() == null || shot.audioAssetId().isBlank()
                            ? null
                            : resolveAudioUri(request.projectId(), shot.audioAssetId(), assetCache)));
        }
        String bgmUri = request.bgmAssetId() == null || request.bgmAssetId().isBlank()
                ? null
                : resolveAudioUri(request.projectId(), request.bgmAssetId(), assetCache);
        String aspectRatio = request.aspectRatio() == null || request.aspectRatio().isBlank()
                ? "16:9"
                : request.aspectRatio();

        Instant now = Instant.now();
        FilmCompileTask task = tasks.save(new FilmCompileTask(
                "film_" + UUID.randomUUID(),
                request.projectId(),
                userId,
                FilmCompileStatus.QUEUED,
                null,
                null,
                null,
                null,
                now,
                now));
        executor.execute(() -> run(task, entries, aspectRatio, bgmUri));
        return toResponse(task);
    }

    @Override
    public FilmCompileStatusResponseDTO get(String taskId) {
        FilmCompileTask task = tasks.findById(taskId)
                .orElseThrow(() -> problem(HttpStatus.NOT_FOUND, "film_task_not_found", "合成任务不存在"));
        if (!currentUser.userId().equals(task.userId())) {
            throw problem(HttpStatus.NOT_FOUND, "film_task_not_found", "合成任务不存在");
        }
        return toResponse(task);
    }

    private void run(FilmCompileTask task, List<CompileEntry> entries, String aspectRatio, String bgmUri) {
        save(task, FilmCompileStatus.RUNNING, null, null, null, null);
        if (!compiler.ffmpegAvailable()) {
            save(task, FilmCompileStatus.FAILED, "ffmpeg_unavailable",
                    "服务器未安装 ffmpeg，无法合成成片", null, null);
            return;
        }
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("film-compile-");
            Map<String, Path> downloaded = downloadInputs(entries, bgmUri, workDir);
            List<VideoCompilePort.CompileClip> clips = new ArrayList<>(entries.size());
            for (CompileEntry entry : entries) {
                clips.add(new VideoCompilePort.CompileClip(
                        downloaded.get(entry.storageUri()),
                        entry.transition(),
                        entry.durationSeconds() == null ? 0 : entry.durationSeconds(),
                        entry.audioStorageUri() == null ? null : downloaded.get(entry.audioStorageUri())));
            }
            Path bgm = bgmUri == null ? null : downloaded.get(bgmUri);
            Path output = compiler.compile(clips, workDir, new VideoCompilePort.CompileOptions(aspectRatio, bgm));
            StorageService.StoredFile stored = storage.store(
                    task.projectId(),
                    task.taskId(),
                    "film",
                    new StorageService.UploadFile(
                            Files.readAllBytes(output), task.taskId() + ".mp4", "video/mp4"));
            // 登记为项目资产（type=video）：前端下载/入库/复用走既有资产投递链，不裸用存储 URI
            String assetId = assetRegistrar.register(
                    task.projectId(), task.userId(), "video", "成片", stored);
            save(task, FilmCompileStatus.SUCCEEDED, null, null, stored.storageUri(), assetId);
        } catch (Exception e) {
            log.warn("film compile {} failed: {}", task.taskId(), e.toString());
            save(task, FilmCompileStatus.FAILED, "film_compile_failed", truncate(e.toString()), null, null);
        } finally {
            deleteRecursively(workDir);
        }
    }

    private void validate(FilmCompileRequestDTO request) {
        if (request == null || request.projectId() == null || request.projectId().isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "projectId 不能为空");
        }
        if (request.shots() == null || request.shots().isEmpty()) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_compile_invalid", "至少需要一个镜头");
        }
        for (FilmCompileRequestDTO.Shot shot : request.shots()) {
            if (shot == null || shot.assetId() == null || shot.assetId().isBlank()) {
                throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_compile_invalid", "镜头 assetId 不能为空");
            }
            if (shot.transition() != null && !TRANSITIONS.contains(shot.transition())) {
                throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_compile_invalid",
                        "transition 只支持 cut/dissolve");
            }
            if (shot.durationSeconds() != null
                    && (!Double.isFinite(shot.durationSeconds()) || shot.durationSeconds() <= 0)) {
                throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_compile_invalid",
                        "durationSeconds 必须为正数");
            }
        }
        if (request.aspectRatio() != null && !request.aspectRatio().isBlank()
                && !ASPECT_RATIOS.contains(request.aspectRatio())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_compile_invalid",
                    "aspectRatio 只支持 16:9/9:16/1:1/4:3/3:4");
        }
    }

    /**
     * 按唯一 URI 去重后用 JDK 25 虚拟线程有界并发拉取素材落盘：
     * 复用素材只下载一次、本地共享只读路径，structured close 保证失败时所有拉取线程收敛后再删临时目录。
     */
    private Map<String, Path> downloadInputs(List<CompileEntry> entries, String bgmUri, Path workDir) throws Exception {
        Map<String, Path> targets = new LinkedHashMap<>();
        int videoIndex = 0;
        int audioIndex = 0;
        for (CompileEntry entry : entries) {
            if (!targets.containsKey(entry.storageUri())) {
                targets.put(entry.storageUri(), workDir.resolve("shot-" + (videoIndex++) + ".mp4"));
            }
            if (entry.audioStorageUri() != null && !targets.containsKey(entry.audioStorageUri())) {
                targets.put(entry.audioStorageUri(), workDir.resolve("audio-" + (audioIndex++)));
            }
        }
        if (bgmUri != null && !targets.containsKey(bgmUri)) {
            targets.put(bgmUri, workDir.resolve("bgm"));
        }
        if (targets.size() <= 1) {
            for (Map.Entry<String, Path> target : targets.entrySet()) {
                Files.write(target.getValue(), storage.read(target.getKey()).content());
            }
            return targets;
        }
        Semaphore permits = new Semaphore(MAX_CONCURRENT_DOWNLOADS);
        try (ExecutorService fetchers = Executors.newThreadPerTaskExecutor(
                Thread.ofVirtual().name("film-fetch-", 1).factory())) {
            List<Future<?>> futures = new ArrayList<>(targets.size());
            for (Map.Entry<String, Path> target : targets.entrySet()) {
                futures.add(fetchers.submit(() -> {
                    permits.acquire();
                    try {
                        Files.write(target.getValue(), storage.read(target.getKey()).content());
                    } finally {
                        permits.release();
                    }
                    return null;
                }));
            }
            try {
                for (Future<?> future : futures) {
                    future.get();
                }
            } catch (ExecutionException failure) {
                for (Future<?> future : futures) {
                    future.cancel(true);
                }
                Throwable cause = failure.getCause();
                if (cause instanceof Exception exception) {
                    throw exception;
                }
                throw new IllegalStateException(cause);
            } catch (InterruptedException interrupted) {
                for (Future<?> future : futures) {
                    future.cancel(true);
                }
                Thread.currentThread().interrupt();
                throw interrupted;
            }
        }
        return targets;
    }

    private AssetEntity lookupProjectAsset(String projectId, String assetId,
                                           Map<String, AssetEntity> cache) {
        if (cache.containsKey(assetId)) {
            return cache.get(assetId);
        }
        AssetEntity asset = assets.findByProject(projectId, assetId);
        cache.put(assetId, asset);
        return asset;
    }

    private String resolveVideoUri(String projectId, String assetId,
                                   Map<String, AssetEntity> cache) {
        AssetEntity asset = lookupProjectAsset(projectId, assetId, cache);
        if (asset == null) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_found",
                    "镜头素材不存在或不属于该项目: " + assetId);
        }
        if (!"video".equals(asset.getType())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_video",
                    "镜头素材不是视频: " + assetId);
        }
        if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_found",
                    "镜头素材没有视频文件: " + assetId);
        }
        return asset.getStorageUri();
    }

    /** 配音/BGM 资产解析：必须为 audio 类型（不存在/无文件复用 not_found 语义）。 */
    private String resolveAudioUri(String projectId, String assetId,
                                   Map<String, AssetEntity> cache) {
        AssetEntity asset = lookupProjectAsset(projectId, assetId, cache);
        if (asset == null) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_found",
                    "音频素材不存在或不属于该项目: " + assetId);
        }
        if (!"audio".equals(asset.getType())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_audio",
                    "音频素材不是音频: " + assetId);
        }
        if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "film_asset_not_found",
                    "音频素材没有文件: " + assetId);
        }
        return asset.getStorageUri();
    }

    private static String normalizeTransition(String transition) {
        return transition == null || transition.isBlank() ? "cut" : transition;
    }

    private void save(FilmCompileTask task, FilmCompileStatus status,
                      String errorCode, String errorMessage, String resultVideoUri, String resultAssetId) {
        try {
            tasks.save(new FilmCompileTask(task.taskId(), task.projectId(), task.userId(),
                    status, errorCode, errorMessage, resultVideoUri, resultAssetId,
                    task.createdAt(), Instant.now()));
        } catch (Exception e) {
            log.warn("film compile {} cannot persist status {}: {}",
                    task.taskId(), status, e.toString());
        }
    }

    private static void deleteRecursively(Path dir) {
        if (dir == null) {
            return;
        }
        try (var paths = Files.walk(dir)) {
            paths.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        } catch (Exception e) {
            log.warn("film compile cannot clean temp dir {}: {}", dir, e.toString());
        }
    }

    private static String truncate(String message) {
        return message.length() <= 800 ? message : message.substring(0, 800) + "...";
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }

    private static FilmCompileStatusResponseDTO toResponse(FilmCompileTask task) {
        return new FilmCompileStatusResponseDTO(
                task.taskId(),
                task.projectId(),
                task.status().value(),
                task.errorCode(),
                task.errorMessage(),
                task.resultVideoUri(),
                task.resultAssetId(),
                task.createdAt(),
                task.updatedAt());
    }

    /** Resolved per-shot input: storage URI + normalized transition + optional trim duration/audio URI. */
    private record CompileEntry(String storageUri, String transition, Double durationSeconds, String audioStorageUri) {
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
