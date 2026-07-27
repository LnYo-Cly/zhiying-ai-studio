package io.github.lnyocly.zhiying.generation.application;

import io.github.lnyocly.zhiying.generation.domain.GenerationCandidate;
import io.github.lnyocly.zhiying.generation.domain.GenerationError;
import io.github.lnyocly.zhiying.generation.domain.GenerationTask;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;
import io.github.lnyocly.zhiying.asset.application.StorageService;
import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.persistence.CreditLedgerMapper;
import io.github.lnyocly.zhiying.billing.persistence.LedgerRow;
import io.github.lnyocly.zhiying.generation.persistence.JdbcGenerationTaskRepository;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Advances queued generation tasks to a terminal state.
 *
 * <p>Submission happens here rather than in the create request so task creation stays fast and
 * independent of provider availability; the request payload is persisted for exactly this.
 */
@Component
@ConditionalOnProperty(prefix = "zhiying.generation.poll", name = "enabled", havingValue = "true")
public class GenerationTaskPoller {

    private static final Logger log = LoggerFactory.getLogger(GenerationTaskPoller.class);

    private final JdbcGenerationTaskRepository repository;
    private final VideoGenerationAdapter adapter;
    private final GenerationProviderProperties properties;
    private final FeatureFlagService featureFlags;
    private final CreditService creditService;
    private final CreditLedgerMapper creditLedgerMapper;
    private final StorageService storageService;

    public GenerationTaskPoller(
            JdbcGenerationTaskRepository repository,
            VideoGenerationAdapter adapter,
            GenerationProviderProperties properties,
            FeatureFlagService featureFlags,
            CreditService creditService,
            CreditLedgerMapper creditLedgerMapper,
            StorageService storageService
    ) {
        this.repository = repository;
        this.adapter = adapter;
        this.properties = properties;
        this.featureFlags = featureFlags;
        this.creditService = creditService;
        this.creditLedgerMapper = creditLedgerMapper;
        this.storageService = storageService;
    }

    @Scheduled(fixedDelayString = "${zhiying.generation.poll.interval-ms:5000}")
    public void tick() {
        if (!featureFlags.enabled(FeatureFlagService.GENERATION_API)) {
            return;
        }
        List<GenerationTask> pending;
        try {
            pending = repository.findPending(properties.getPoll().getBatchSize());
        } catch (Exception ex) {
            log.warn("generation poll: cannot read pending tasks: {}", ex.toString());
            return;
        }
        for (GenerationTask task : pending) {
            try {
                advance(task);
            } catch (Exception ex) {
                // One bad task must not stall the batch.
                log.warn("generation poll: task {} failed to advance: {}", task.taskId(), ex.toString());
                fail(task, "generation_provider_error", ex.toString());
            }
        }
    }

    private void advance(GenerationTask task) throws Exception {
        if (expired(task)) {
            fail(task, "generation_timeout", "task exceeded " + properties.getPoll().getMaxAgeMinutes() + " minutes");
            return;
        }
        if (!adapter.supports(task.model())) {
            // Leave it queued rather than failing: the provider may just be unconfigured here.
            return;
        }
        if (task.status() == GenerationTaskStatus.QUEUED) {
            String providerTaskId = adapter.submit(task);
            save(task, GenerationTaskStatus.SUBMITTED, providerTaskId, task.candidates(), null, null);
            return;
        }
        if (task.providerTaskId() == null || task.providerTaskId().isBlank()) {
            fail(task, "generation_provider_error", "task is " + task.status().value() + " with no provider id");
            return;
        }

        VideoGenerationAdapter.ProviderTaskStatus response = adapter.poll(task);
        GenerationTaskStatus next = VideoGenerationAdapter.mapStatus(response.status());
        if (next == GenerationTaskStatus.SUCCEEDED) {
            String videoUrl = response.videoUrl();
            // Persist the video to permanent storage so the provider's ~24h expiry does not matter.
            try {
                StorageService.StoredFile stored = storageService.storeFromUrl(task.projectId(), "video", videoUrl);
                videoUrl = stored.storageUri();
            } catch (Exception e) {
                log.warn("video storage failed for {}: {}", task.taskId(), e.toString());
                // Fallback: keep the original provider URL
            }
            if (videoUrl == null || videoUrl.isBlank()) {
                // Reported done without an asset: treat as failure, never as a delivered result.
                fail(task, "generation_provider_error", "provider reported success without a video url");
                return;
            }
            GenerationCandidate candidate = new GenerationCandidate(
                    task.taskId() + "_c1",
                    GenerationTaskStatus.SUCCEEDED,
                    videoUrl,
                    null,
                    null,
                    null,
                    task.model(),
                    // Ark signs the URL with a ~24h expiry; downstream must re-host before it lapses.
                    Map.of("providerTaskId", task.providerTaskId(), "providerStatus", String.valueOf(response.status()))
            );
            save(task, next, task.providerTaskId(), List.of(candidate), null, Instant.now());
            settleCredits(task.taskId());
            return;
        }
        if (next == GenerationTaskStatus.FAILED || next == GenerationTaskStatus.CANCELLED) {
            String detail = response.errorMessage() == null
                    ? "provider status: " + response.status()
                    : response.errorMessage();
            save(task, next, task.providerTaskId(), task.candidates(),
                    new GenerationError("generation_provider_error", detail, false),
                    Instant.now());
            refundCredits(task.taskId());
            return;
        }
        if (next != task.status()) {
            save(task, next, task.providerTaskId(), task.candidates(), null, null);
        }
    }

    private boolean expired(GenerationTask task) {
        Instant createdAt = task.createdAt();
        if (createdAt == null) return false;
        return Duration.between(createdAt, Instant.now()).toMinutes() >= properties.getPoll().getMaxAgeMinutes();
    }

    private void fail(GenerationTask task, String code, String message) {
        try {
            save(task, GenerationTaskStatus.FAILED, task.providerTaskId(), task.candidates(),
                    new GenerationError(code, message, false), Instant.now());
            refundCredits(task.taskId());
        } catch (Exception ex) {
            log.warn("generation poll: cannot persist failure for {}: {}", task.taskId(), ex.toString());
        }
    }

    /**
     * Settle or refund a frozen credit reservation for a task that reached terminal state.
     * The freeze ref is (gen_freeze, taskId); settle and refund use distinct ref types so the
     * UNIQUE constraint allows each once.
     */
    private void settleCredits(String taskId) {
        LedgerRow freeze = creditLedgerMapper.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) return;
        int frozenAmount = Math.abs(freeze.getAmount());
        try {
            creditService.settle(freeze.getUserId(), frozenAmount, "gen_settle", taskId);
        } catch (Exception ex) {
            log.warn("credit settle failed for {}: {}", taskId, ex.toString());
        }
    }

    private void refundCredits(String taskId) {
        LedgerRow freeze = creditLedgerMapper.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) return;
        int frozenAmount = Math.abs(freeze.getAmount());
        try {
            creditService.refund(freeze.getUserId(), frozenAmount, "gen_refund", taskId);
        } catch (Exception ex) {
            log.warn("credit refund failed for {}: {}", taskId, ex.toString());
        }
    }

    private void save(
            GenerationTask task,
            GenerationTaskStatus status,
            String providerTaskId,
            List<GenerationCandidate> candidates,
            GenerationError error,
            Instant completedAt
    ) {
        repository.save(new GenerationTask(
                task.taskId(),
                task.projectId(),
                task.shotId(),
                task.model(),
                task.candidateCount(),
                task.idempotencyKey(),
                task.requestFingerprint(),
                task.requestPayloadJson(),
                status,
                providerTaskId,
                candidates == null ? List.of() : candidates,
                error,
                task.createdAt(),
                Instant.now(),
                completedAt
        ));
    }
}
