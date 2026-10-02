package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * 单任务生命周期推进：submit → poll → 终态收敛（转存/积分/composer/agent 唤醒）。
 * 每次状态落库同步发布 generation-task.v1 快照事件——SSE 订阅方拿到的是与
 * REST get 一致的响应体。由 {@code GenerationJobWorker} 驱动；主 API 不执行生成。
 */
@Component
public class GenerationTaskExecutor {
    private static final Logger log = LoggerFactory.getLogger(GenerationTaskExecutor.class);

    private final GenerationTaskRepository repository;
    private final VideoGenerationAdapter adapter;
    private final CreditCaseImpl creditService;
    private final CreditLedgerRepository creditLedger;
    private final StorageService storageService;
    private final ComposerSubmissionFinalizerPort composerFinalizer;
    private final GeneratedAssetRegistrar generatedAssets;
    private final IStudioAgentCase agentCase;
    private final ObjectMapper objectMapper;
    private final GenerationEventBus eventBus;

    public GenerationTaskExecutor(
            GenerationTaskRepository repository,
            VideoGenerationAdapter adapter,
            CreditCaseImpl creditService,
            CreditLedgerRepository creditLedger,
            StorageService storageService,
            ComposerSubmissionFinalizerPort composerFinalizer,
            GeneratedAssetRegistrar generatedAssets,
            IStudioAgentCase agentCase,
            ObjectMapper objectMapper,
            GenerationEventBus eventBus
    ) {
        this.repository = repository;
        this.adapter = adapter;
        this.creditService = creditService;
        this.creditLedger = creditLedger;
        this.storageService = storageService;
        this.composerFinalizer = composerFinalizer;
        this.generatedAssets = generatedAssets;
        this.agentCase = agentCase;
        this.objectMapper = objectMapper;
        this.eventBus = eventBus;
    }

    /** 批量复活入口：把仍处于非终态的任务逐一推进一步（队列丢消息/claim 过期的兜底）。 */
    public int advancePending(int limit, int maxAgeMinutes) {
        int advanced = 0;
        for (GenerationTask task : repository.findPending(limit)) {
            try {
                advance(task, maxAgeMinutes);
                advanced++;
            } catch (Exception exception) {
                log.warn("generation executor: task {} failed to advance: {}", task.taskId(), exception.toString());
                fail(task, "generation_provider_error", exception.toString());
            }
        }
        return advanced;
    }

    /** 推进一步：QUEUED 提交、SUBMITTED/RUNNING 轮询收敛、超时判死。返回最新状态。 */
    public GenerationTask advance(GenerationTask task, int maxAgeMinutes) throws Exception {
        // 终态短路：取消行在此幂等退款（gen_refund 按 ref 去重），其余终态原样返回。
        if (task.status().isTerminal()) {
            if (task.status() == GenerationTaskStatus.CANCELLED) refundCredits(task.taskId());
            return task;
        }
        if (expired(task, maxAgeMinutes)) {
            fail(task, "generation_timeout", "task exceeded " + maxAgeMinutes + " minutes");
            return repository.findById(task.taskId()).orElse(task);
        }
        if (!adapter.supports(task.model())) return task;
        if (task.status() == GenerationTaskStatus.QUEUED) {
            return save(task, GenerationTaskStatus.SUBMITTED, adapter.submit(task).providerTaskId(),
                    task.candidates(), null, null);
        }
        if (task.providerTaskId() == null || task.providerTaskId().isBlank()) {
            fail(task, "generation_provider_error", "task is " + task.status().value() + " with no provider id");
            return repository.findById(task.taskId()).orElse(task);
        }
        VideoGenerationAdapter.ProviderTaskStatus response = adapter.poll(task);
        GenerationTaskStatus next = response.status();
        if (next == GenerationTaskStatus.SUCCEEDED) {
            final StorageService.StoredFile[] firstStored = new StorageService.StoredFile[1];
            List<GenerationCandidate> candidates = response.candidates().stream().map(candidate -> {
                String videoUrl = candidate.videoUri();
                try {
                    StorageService.StoredFile stored = storageService.storeFromUrl(task.projectId(), "video", videoUrl);
                    videoUrl = stored.storageUri();
                    if (firstStored[0] == null) firstStored[0] = stored;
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
                return repository.findById(task.taskId()).orElse(task);
            }
            GenerationTask saved = save(task, next, task.providerTaskId(), candidates, null, Instant.now());
            if (saved.status() != next) return absorbedByConcurrentCancel(task, saved);
            settleCredits(task.taskId());
            finalizeComposerSuccess(task, firstStored[0]);
            registerAgentAsset(task, firstStored[0]);
            wakeAgent(task, taskResult(task.taskId(), next, candidates, null));
            return saved;
        }
        if (next == GenerationTaskStatus.FAILED || next == GenerationTaskStatus.CANCELLED) {
            String detail = response.error() == null ? "provider status: " + next.value() : response.error().message();
            GenerationError error = new GenerationError("generation_provider_error", detail, false);
            GenerationTask saved = save(task, next, task.providerTaskId(), task.candidates(), error, Instant.now());
            if (saved.status() != next) return absorbedByConcurrentCancel(task, saved);
            refundCredits(task.taskId());
            notifyComposerFailure(task, "generation_provider_error", detail);
            wakeAgent(task, taskResult(task.taskId(), next, task.candidates(), error));
            return saved;
        }
        if (next != task.status()) {
            return save(task, next, task.providerTaskId(), task.candidates(), null, null);
        }
        return task;
    }

    /**
     * 并发取消抢先落终态时 save 被吸收：行保持首个终态，按取消语义退款并通知，
     * agent 唤醒携带真实落库快照。
     */
    private GenerationTask absorbedByConcurrentCancel(GenerationTask task, GenerationTask saved) {
        refundCredits(task.taskId());
        notifyComposerFailure(task, "generation_cancelled", "任务在完成前被取消");
        wakeAgent(task, taskResult(task.taskId(), saved.status(), saved.candidates(), saved.error()));
        return saved;
    }

    private boolean expired(GenerationTask task, int maxAgeMinutes) {
        return task.createdAt() != null
                && Duration.between(task.createdAt(), Instant.now()).toMinutes() >= maxAgeMinutes;
    }

    private void fail(GenerationTask task, String code, String message) {
        try {
            GenerationError error = new GenerationError(code, message, false);
            save(task, GenerationTaskStatus.FAILED, task.providerTaskId(), task.candidates(),
                    error, Instant.now());
            refundCredits(task.taskId());
            notifyComposerFailure(task, code, message);
            wakeAgent(task, taskResult(task.taskId(), GenerationTaskStatus.FAILED, task.candidates(), error));
        } catch (Exception exception) {
            log.warn("generation executor: cannot persist failure for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** Agent wake: a terminal task may own a parked ASYNC_OPERATION wait. Contained — the sweeper owns recovery. */
    private void wakeAgent(GenerationTask task, Map<String, Object> result) {
        try {
            agentCase.deliverAsyncOperationResult(task.taskId(), result);
        } catch (Exception exception) {
            log.warn("generation executor: agent wake failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    private Map<String, Object> taskResult(String taskId, GenerationTaskStatus status,
                                           List<GenerationCandidate> candidates, GenerationError error) {
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("ok", status == GenerationTaskStatus.SUCCEEDED);
        out.put("status", status.value());
        out.put("taskId", taskId);
        List<Map<String, Object>> items = new java.util.ArrayList<>();
        if (candidates != null) {
            for (GenerationCandidate candidate : candidates) {
                Map<String, Object> item = new java.util.LinkedHashMap<>();
                item.put("candidateId", candidate.candidateId());
                item.put("videoUrl", candidate.videoUri());
                item.put("thumbnailUri", candidate.thumbnailUri());
                item.put("durationMs", candidate.durationMs());
                items.add(item);
            }
        }
        out.put("candidates", items);
        if (error != null) {
            out.put("error", Map.of("code", error.code(), "message", error.message()));
        }
        return out;
    }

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
            log.warn("generation executor: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    private void notifyComposerFailure(GenerationTask task, String code, String message) {
        String submissionId = composerSubmissionId(task);
        if (submissionId == null) return;
        try {
            composerFinalizer.onVideoTaskFailed(submissionId, code, message);
        } catch (Exception exception) {
            log.warn("generation executor: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** Agent 发起的任务产物登记为 Agent 域项目资产；登记失败不阻断终态。 */
    private void registerAgentAsset(GenerationTask task, StorageService.StoredFile stored) {
        if (stored == null || generatedAssets == null) {
            return;
        }
        JsonNode pkg;
        try {
            pkg = objectMapper.readTree(task.requestPayloadJson()).path("referencePackage");
        } catch (Exception exception) {
            return;
        }
        if (!"agent".equals(pkg.path("origin").asText(null))) {
            return;
        }
        String name = pkg.path("shot").path("prompt").asText(null);
        try {
            generatedAssets.register(task.projectId(), task.ownerUserId(), "video", name, stored,
                    GeneratedAssetRegistrar.Origin.AGENT);
        } catch (Exception exception) {
            log.warn("generation executor: agent asset register failed for {}: {}", task.taskId(), exception.toString());
        }
    }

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

    /** 落库即广播：SSE 订阅方拿到的快照与 REST get 响应同型。 */
    private GenerationTask save(GenerationTask task, GenerationTaskStatus status, String providerTaskId,
                                List<GenerationCandidate> candidates, GenerationError error, Instant completedAt) {
        GenerationTask saved = repository.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(),
                task.model(), task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(),
                task.requestPayloadJson(), task.ownerUserId(), status, providerTaskId,
                candidates == null ? List.of() : candidates, error, task.createdAt(), Instant.now(), completedAt));
        publishSnapshot(saved);
        return saved;
    }

    /** 终态/中间态快照广播；载荷失败只记日志，不阻断生命周期。 */
    void publishSnapshot(GenerationTask task) {
        try {
            eventBus.publish(task.taskId(), objectMapper.writeValueAsString(GenerationTaskViews.toResponse(task)));
        } catch (Exception exception) {
            log.warn("generation executor: event publish failed for {}: {}", task.taskId(), exception.toString());
        }
    }
}
