package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.springframework.beans.factory.annotation.Value;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@Component
@ConditionalOnProperty(prefix = "zhiying.generation.poll", name = "enabled", havingValue = "true")
public class GenerationTaskPoller {
    private static final Logger log = LoggerFactory.getLogger(GenerationTaskPoller.class);

    @Value("${zhiying.generation.poll.batch-size:10}")
    private int batchSize = 10;

    @Value("${zhiying.generation.poll.max-age-minutes:30}")
    private int maxAgeMinutes = 30;

    private final GenerationTaskRepository repository;
    private final VideoGenerationAdapter adapter;
    private final FeatureFlagCaseImpl featureFlags;
    private final CreditCaseImpl creditService;
    private final CreditLedgerRepository creditLedger;
    private final StorageService storageService;
    private final ComposerSubmissionFinalizerPort composerFinalizer;
    private final ObjectMapper objectMapper;

    public GenerationTaskPoller(
            GenerationTaskRepository repository,
            VideoGenerationAdapter adapter,
            FeatureFlagCaseImpl featureFlags,
            CreditCaseImpl creditService,
            CreditLedgerRepository creditLedger,
            StorageService storageService,
            ComposerSubmissionFinalizerPort composerFinalizer,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.adapter = adapter;
        this.featureFlags = featureFlags;
        this.creditService = creditService;
        this.creditLedger = creditLedger;
        this.storageService = storageService;
        this.composerFinalizer = composerFinalizer;
        this.objectMapper = objectMapper;
    }

    @Scheduled(fixedDelayString = "${zhiying.generation.poll.interval-ms:5000}")
    public void tick() {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) return;
        List<GenerationTask> pending;
        try {
            pending = repository.findPending(batchSize);
        } catch (Exception exception) {
            log.warn("generation poll: cannot read pending tasks: {}", exception.toString());
            return;
        }
        for (GenerationTask task : pending) {
            try {
                advance(task);
            } catch (Exception exception) {
                log.warn("generation poll: task {} failed to advance: {}", task.taskId(), exception.toString());
                fail(task, "generation_provider_error", exception.toString());
            }
        }
    }

    private void advance(GenerationTask task) throws Exception {
        if (expired(task)) {
            fail(task, "generation_timeout", "task exceeded " + maxAgeMinutes + " minutes");
            return;
        }
        if (!adapter.supports(task.model())) return;
        if (task.status() == GenerationTaskStatus.QUEUED) {
            save(task, GenerationTaskStatus.SUBMITTED, adapter.submit(task).providerTaskId(), task.candidates(), null, null);
            return;
        }
        if (task.providerTaskId() == null || task.providerTaskId().isBlank()) {
            fail(task, "generation_provider_error", "task is " + task.status().value() + " with no provider id");
            return;
        }
        VideoGenerationAdapter.ProviderTaskStatus response = adapter.poll(task);
        GenerationTaskStatus next = response.status();
        if (next == GenerationTaskStatus.SUCCEEDED) {
            final StorageService.StoredFile[] composerVideo = new StorageService.StoredFile[1];
            List<GenerationCandidate> candidates = response.candidates().stream().map(candidate -> {
                String videoUrl = candidate.videoUri();
                try {
                    StorageService.StoredFile stored = storageService.storeFromUrl(task.projectId(), "video", videoUrl);
                    videoUrl = stored.storageUri();
                    if (composerVideo[0] == null) composerVideo[0] = stored;
                } catch (Exception exception) {
                    log.warn("video storage failed for {}: {}", task.taskId(), exception.toString());
                }
                return new GenerationCandidate(
                        candidate.candidateId(), GenerationTaskStatus.SUCCEEDED, videoUrl,
                        candidate.thumbnailUri(), candidate.tailFrameUri(), candidate.durationMs(), task.model(),
                        candidate.providerMetadata() == null ? Map.of() : candidate.providerMetadata());
            }).toList();
            if (candidates.isEmpty() || candidates.get(0).videoUri() == null || candidates.get(0).videoUri().isBlank()) {
                fail(task, "generation_provider_error", "provider reported success without a video url");
                return;
            }
            save(task, next, task.providerTaskId(), candidates, null, Instant.now());
            settleCredits(task.taskId());
            finalizeComposerSuccess(task, composerVideo[0]);
            return;
        }
        if (next == GenerationTaskStatus.FAILED || next == GenerationTaskStatus.CANCELLED) {
            String detail = response.error() == null ? "provider status: " + next.value() : response.error().message();
            save(task, next, task.providerTaskId(), task.candidates(),
                    new GenerationError("generation_provider_error", detail, false), Instant.now());
            refundCredits(task.taskId());
            notifyComposerFailure(task, "generation_provider_error", detail);
            return;
        }
        if (next != task.status()) save(task, next, task.providerTaskId(), task.candidates(), null, null);
    }

    private boolean expired(GenerationTask task) {
        return task.createdAt() != null
                && Duration.between(task.createdAt(), Instant.now()).toMinutes() >= maxAgeMinutes;
    }

    private void fail(GenerationTask task, String code, String message) {
        try {
            save(task, GenerationTaskStatus.FAILED, task.providerTaskId(), task.candidates(),
                    new GenerationError(code, message, false), Instant.now());
            refundCredits(task.taskId());
            notifyComposerFailure(task, code, message);
        } catch (Exception exception) {
            log.warn("generation poll: cannot persist failure for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** Composer 桥接任务成功：结果已转存则注册资产推 succeeded，否则按失败退款。 */
    private void finalizeComposerSuccess(GenerationTask task, StorageService.StoredFile stored) {
        String submissionId = composerSubmissionId(task);
        if (submissionId == null) return;
        try {
            if (stored == null) {
                composerFinalizer.onVideoTaskFailed(submissionId, "video_storage_failed",
                        "生成视频转存失败，已退还积分。");
            } else {
                composerFinalizer.onVideoTaskSucceeded(submissionId, stored);
            }
        } catch (Exception exception) {
            log.warn("generation poll: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    private void notifyComposerFailure(GenerationTask task, String code, String message) {
        String submissionId = composerSubmissionId(task);
        if (submissionId == null) return;
        try {
            composerFinalizer.onVideoTaskFailed(submissionId, code, message);
        } catch (Exception exception) {
            log.warn("generation poll: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** referencePackage.composerSubmissionId 存在即桥接任务；解析失败视为普通任务。 */
    private String composerSubmissionId(GenerationTask task) {
        try {
            JsonNode node = objectMapper.readTree(task.requestPayloadJson())
                    .path("referencePackage").path("composerSubmissionId");
            return node.isTextual() && !node.asText().isBlank() ? node.asText() : null;
        } catch (Exception exception) {
            return null;
        }
    }

    private void settleCredits(String taskId) {
        LedgerEntryEntity freeze = creditLedger.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) return;
        try {
            creditService.settle(freeze.getUserId(), Math.abs(freeze.getAmount()), "gen_settle", taskId);
        } catch (Exception exception) {
            log.warn("credit settle failed for {}: {}", taskId, exception.toString());
        }
    }

    private void refundCredits(String taskId) {
        LedgerEntryEntity freeze = creditLedger.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) return;
        try {
            creditService.refund(freeze.getUserId(), Math.abs(freeze.getAmount()), "gen_refund", taskId);
        } catch (Exception exception) {
            log.warn("credit refund failed for {}: {}", taskId, exception.toString());
        }
    }

    private void save(GenerationTask task, GenerationTaskStatus status, String providerTaskId,
                      List<GenerationCandidate> candidates, GenerationError error, Instant completedAt) {
        repository.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(), task.requestPayloadJson(),
                task.ownerUserId(), status, providerTaskId, candidates == null ? List.of() : candidates, error,
                task.createdAt(), Instant.now(), completedAt));
    }
}
