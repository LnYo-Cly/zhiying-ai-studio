package io.github.lnyocly.zhiying.cases.music;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.music.dto.MusicTaskResponseDTO;
import io.github.lnyocly.zhiying.api.music.dto.SunoMusicRequestDTO;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.music.adapter.port.MusicGenerationPort;
import io.github.lnyocly.zhiying.domain.music.adapter.repository.MusicTaskRepository;
import io.github.lnyocly.zhiying.domain.music.model.MusicTask;
import io.github.lnyocly.zhiying.domain.music.model.MusicTaskStatus;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * BGM（Suno）独立链路：提交即同步拿渠道任务号入库，单线程 executor 轮询到终态；
 * 成功转存注册为项目音频资产。与 composer 生成面板解耦（本期 BGM 不进画布模态）。
 */
@Service
public class MusicCaseImpl implements IMusicCase {

    private static final Logger log = LoggerFactory.getLogger(MusicCaseImpl.class);

    // ponytail: 轮询参数写死（5s/10min，Suno 一首歌通常 1-2 分钟）；
    // 渠道变慢或多并发时再外提配置/并发化。
    private static final long POLL_INTERVAL_MS = 5_000;
    private static final long POLL_DEADLINE_MS = 10 * 60_000;

    private final MusicTaskRepository tasks;
    private final MusicGenerationPort music;
    private final StorageService storage;
    private final GeneratedAssetRegistrar assets;
    private final CurrentUserPort currentUser;
    private final ProjectAccessGuard accessGuard;

    // ponytail: 轮询参数写死（5s/10min，Suno 一首歌通常 1-2 分钟）；
    // 渠道变慢或多并发时再外提配置/并发化。测试可缩短 interval。
    long pollIntervalMs = POLL_INTERVAL_MS;

    // JDK 25 virtual threads: concurrent BGM polling without single-thread head-of-line blocking.
    private final ExecutorService executor = Executors.newThreadPerTaskExecutor(
            Thread.ofVirtual().name("music-bgm-", 1).factory());

    public MusicCaseImpl(MusicTaskRepository tasks, MusicGenerationPort music, StorageService storage,
                         GeneratedAssetRegistrar assets, CurrentUserPort currentUser,
                         ProjectAccessGuard accessGuard) {
        this.tasks = tasks;
        this.music = music;
        this.storage = storage;
        this.assets = assets;
        this.currentUser = currentUser;
        this.accessGuard = accessGuard;
    }

    @Override
    public MusicTaskResponseDTO submit(SunoMusicRequestDTO request) {
        if (request == null || request.projectId() == null || request.projectId().isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "projectId 不能为空");
        }
        if (blank(request.prompt()) && blank(request.gptDescriptionPrompt()) && blank(request.tags())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "music_invalid_request",
                    "prompt / gptDescriptionPrompt / tags 至少提供一项");
        }
        accessGuard.requireAccess(request.projectId(), ProjectAccessGuard.ROLE_EDITOR);
        String userId = currentUser.userId();
        String providerTaskId;
        try {
            providerTaskId = music.submit(new MusicGenerationPort.MusicSubmission(
                    request.prompt(), request.tags(), request.title(), request.gptDescriptionPrompt(),
                    request.makeInstrumental(), request.negativeTags(), request.mv()), userId);
        } catch (Exception exception) {
            log.warn("music submit failed: {}", exception.toString());
            throw problem(HttpStatus.BAD_GATEWAY, "music_submit_failed",
                    "BGM 渠道提交失败：" + exception.getMessage());
        }
        Instant now = Instant.now();
        MusicTask task = tasks.save(new MusicTask(
                "music_" + UUID.randomUUID(), request.projectId(), userId, providerTaskId,
                MusicTaskStatus.QUEUED, null, null, null, null, now, now));
        executor.execute(() -> pollUntilTerminal(task));
        return toResponse(task);
    }

    @Override
    public MusicTaskResponseDTO get(String taskId) {
        MusicTask task = tasks.findById(taskId)
                .orElseThrow(() -> problem(HttpStatus.NOT_FOUND, "music_task_not_found", "BGM 任务不存在"));
        if (!currentUser.userId().equals(task.userId())) {
            throw problem(HttpStatus.NOT_FOUND, "music_task_not_found", "BGM 任务不存在");
        }
        return toResponse(task);
    }

    private void pollUntilTerminal(MusicTask task) {
        save(task, MusicTaskStatus.RUNNING, null, null, null, null);
        long deadline = System.currentTimeMillis() + POLL_DEADLINE_MS;
        while (System.currentTimeMillis() < deadline) {
            MusicGenerationPort.MusicTaskSnapshot snapshot;
            try {
                snapshot = music.poll(task.providerTaskId(), task.userId());
            } catch (Exception exception) {
                log.warn("music poll {} failed: {}", task.taskId(), exception.toString());
                save(task, MusicTaskStatus.FAILED, "music_poll_failed", truncate(exception.toString()), null, null);
                return;
            }
            if (snapshot.succeeded()) {
                finishSuccess(task, snapshot.audioUrl());
                return;
            }
            if (snapshot.terminal()) {
                save(task, MusicTaskStatus.FAILED, "music_generation_failed",
                        truncate(snapshot.failReason() == null ? "渠道生成失败" : snapshot.failReason()), null, null);
                return;
            }
            try {
                Thread.sleep(pollIntervalMs);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            }
        }
        save(task, MusicTaskStatus.FAILED, "music_timeout", "BGM 生成超时", null, null);
    }

    private void finishSuccess(MusicTask task, String audioUrl) {
        if (audioUrl == null || audioUrl.isBlank()) {
            save(task, MusicTaskStatus.FAILED, "music_generation_failed", "渠道成功但未返回音频地址", null, null);
            return;
        }
        try {
            StorageService.StoredFile stored = storage.storeFromUrl(task.projectId(), "audio", audioUrl);
            String assetId = assets.register(task.projectId(), task.userId(), "audio", null, stored);
            if (assetId == null) {
                save(task, MusicTaskStatus.FAILED, "asset_registration_failed", "BGM 结果未能登记为项目资产", null, null);
                return;
            }
            save(task, MusicTaskStatus.SUCCEEDED, null, null, stored.storageUri(), assetId);
        } catch (Exception exception) {
            log.warn("music store {} failed: {}", task.taskId(), exception.toString());
            save(task, MusicTaskStatus.FAILED, "music_store_failed", truncate(exception.toString()), null, null);
        }
    }

    private void save(MusicTask task, MusicTaskStatus status, String errorCode, String errorMessage,
                      String resultAudioUri, String assetId) {
        try {
            tasks.save(new MusicTask(task.taskId(), task.projectId(), task.userId(), task.providerTaskId(),
                    status, errorCode, errorMessage, resultAudioUri, assetId,
                    task.createdAt(), Instant.now()));
        } catch (Exception exception) {
            log.warn("music task {} cannot persist status {}: {}", task.taskId(), status, exception.toString());
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static String truncate(String message) {
        if (message == null) return null;
        return message.length() <= 800 ? message : message.substring(0, 800) + "...";
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }

    private static MusicTaskResponseDTO toResponse(MusicTask task) {
        return new MusicTaskResponseDTO(
                task.taskId(),
                task.projectId(),
                task.status().value(),
                task.errorCode(),
                task.errorMessage(),
                task.resultAudioUri(),
                task.assetId(),
                task.createdAt(),
                task.updatedAt());
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
