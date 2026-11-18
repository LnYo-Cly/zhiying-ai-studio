package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationProviderException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * 单任务生命周期推进：submit → poll → 终态收敛（转存/积分/composer/agent 唤醒）。
 * 每次状态落库同步发布 generation-task.v1 快照事件——SSE 订阅方拿到的是与
 * REST get 一致的响应体。由 {@code GenerationJobWorker} 驱动；主 API 不执行生成。
 * 所有终态副作用只作用于实际落库的状态：并发终态（取消先行）被吸收时，
 * 资金收尾与下游通知都以存储行为准。
 */
@Component
public class GenerationTaskExecutor {
    private static final Logger log = LoggerFactory.getLogger(GenerationTaskExecutor.class);

    private final GenerationTaskRepository repository;
    private final VideoGenerationAdapter adapter;
    private final GenerationBilling billing;
    private final GenerationTerminalEffects effects;
    private final StorageService storageService;
    private final GeneratedAssetRegistrar generatedAssets;
    private final ObjectMapper objectMapper;
    private final GenerationEventBus eventBus;
    /** W4c 有界重试上限与退避参数:尝试次数与期限落库,配置只影响后续新的失败判定。 */
    private final int maxAttempts;
    private final long baseBackoffMs;
    private final long maxBackoffMs;

    public GenerationTaskExecutor(
            GenerationTaskRepository repository,
            VideoGenerationAdapter adapter,
            GenerationBilling billing,
            GenerationTerminalEffects effects,
            StorageService storageService,
            GeneratedAssetRegistrar generatedAssets,
            ObjectMapper objectMapper,
            GenerationEventBus eventBus,
            @Value("${zhiying.generation.retry.max-attempts:5}") int maxAttempts,
            @Value("${zhiying.generation.retry.base-backoff-ms:2000}") long baseBackoffMs,
            @Value("${zhiying.generation.retry.max-backoff-ms:60000}") long maxBackoffMs
    ) {
        this.repository = repository;
        this.adapter = adapter;
        this.billing = billing;
        this.effects = effects;
        this.storageService = storageService;
        this.generatedAssets = generatedAssets;
        this.objectMapper = objectMapper;
        this.eventBus = eventBus;
        this.maxAttempts = Math.max(1, maxAttempts);
        this.baseBackoffMs = Math.max(1, baseBackoffMs);
        this.maxBackoffMs = Math.max(this.baseBackoffMs, maxBackoffMs);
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
        // 终态短路：资金动作按实际落库终态幂等收尾（settle/refund 按 ref 去重），行原样返回。
        if (task.status().isTerminal()) {
            billing.settleForTerminal(task);
            return task;
        }
        if (expired(task, maxAgeMinutes)) {
            fail(task, "generation_timeout", "task exceeded " + maxAgeMinutes + " minutes");
            return repository.findById(task.taskId()).orElse(task);
        }
        if (!adapter.supports(task.model())) return task;
        // W4c 退避闸门:期限在行上,rescan/重启/多实例读到同一上界,到点前不消耗 provider 调用。
        if (task.nextAttemptAt() != null && task.nextAttemptAt().isAfter(Instant.now())) {
            return task;
        }
        if (task.status() == GenerationTaskStatus.QUEUED) {
            try {
                return save(task, GenerationTaskStatus.SUBMITTED, adapter.submit(task).providerTaskId(),
                        task.candidates(), null, null, 0, null);
            } catch (GenerationProviderException failure) {
                return handleProviderFailure(task, failure);
            }
        }
        if (task.providerTaskId() == null || task.providerTaskId().isBlank()) {
            fail(task, "generation_provider_error", "task is " + task.status().value() + " with no provider id");
            return repository.findById(task.taskId()).orElse(task);
        }
        VideoGenerationAdapter.ProviderTaskStatus response;
        try {
            response = adapter.poll(task);
        } catch (GenerationProviderException failure) {
            return handleProviderFailure(task, failure);
        }
        GenerationTaskStatus next = response.status();
        if (next == GenerationTaskStatus.SUCCEEDED) {
            final StorageService.StoredFile[] firstStored = new StorageService.StoredFile[1];
            List<GenerationCandidate> candidates = response.candidates().stream().map(candidate -> {
                String videoUrl = candidate.videoUri();
                String contentHash = null;
                try {
                    StorageService.StoredFile stored = storageService.storeFromUrl(task.projectId(), "video", videoUrl);
                    videoUrl = stored.storageUri();
                    contentHash = stored.checksumSha256();
                    if (firstStored[0] == null) firstStored[0] = stored;
                } catch (Exception exception) {
                    log.warn("video storage failed for {}: {}", task.taskId(), exception.toString());
                }
                return new GenerationCandidate(
                        candidate.candidateId(), GenerationTaskStatus.SUCCEEDED, videoUrl,
                        candidate.thumbnailUri(), candidate.tailFrameUri(), candidate.durationMs(), task.model(),
                        candidate.providerMetadata() == null ? Map.of() : candidate.providerMetadata(),
                        contentHash);
            }).toList();
            if (candidates.isEmpty() || candidates.get(0).videoUri() == null || candidates.get(0).videoUri().isBlank()) {
                fail(task, "generation_provider_error", "provider reported success without a video url");
                return repository.findById(task.taskId()).orElse(task);
            }
            GenerationTask saved = save(task, next, task.providerTaskId(), candidates, null, Instant.now(), 0, null);
            if (saved.status() != next) return absorbedByConcurrentTerminal(task, saved);
            billing.settle(task.taskId());
            effects.notifyComposerSuccess(saved, firstStored[0]);
            registerAgentAsset(saved, firstStored[0]);
            effects.wakeAgent(saved, effects.taskResult(saved, next, candidates, null));
            return saved;
        }
        if (next == GenerationTaskStatus.FAILED || next == GenerationTaskStatus.CANCELLED) {
            String detail = response.error() == null ? "provider status: " + next.value() : response.error().message();
            GenerationError providerError = response.error();
            GenerationError error = new GenerationError("generation_provider_error", detail, false,
                    providerError == null ? null : providerError.category(),
                    providerError == null ? null : providerError.providerContext());
            GenerationTask saved = save(task, next, task.providerTaskId(), task.candidates(), error, Instant.now(),
                    task.attemptCount(), null);
            if (saved.status() != next) return absorbedByConcurrentTerminal(task, saved);
            billing.refund(task.taskId());
            effects.notifyComposerFailure(saved, "generation_provider_error", detail);
            effects.wakeAgent(saved, effects.taskResult(saved, next, saved.candidates(), error));
            return saved;
        }
        if (next != task.status()) {
            // 健康推进重置重试预算:失败是连续性的,一次成功读取即回到干净状态。
            return save(task, next, task.providerTaskId(), task.candidates(), null, null, 0, null);
        }
        return task;
    }

    /**
     * W4c 适配器失败消费:可重试失败累计次数并在持久期限后重来,到上限后以
     * {@code generation_retry_exhausted} 终态落库(保留原始类别/上下文/原因);不可重试
     * (含 submit 结果未知 {@code provider_outcome_unknown})立即终态,绝不盲重放。
     */
    private GenerationTask handleProviderFailure(GenerationTask task, GenerationProviderException failure) {
        if (!failure.retryable()) {
            fail(task, failure.code(), failure.getMessage(), failure.category(), failure.providerContext());
            return repository.findById(task.taskId()).orElse(task);
        }
        int attempts = task.attemptCount() + 1;
        if (attempts >= maxAttempts) {
            String message = "已尝试 " + attempts + " 次仍失败：" + failure.code() + "；" + failure.getMessage();
            fail(task, "generation_retry_exhausted", message, failure.category(), failure.providerContext(), attempts);
            return repository.findById(task.taskId()).orElse(task);
        }
        Instant nextAttemptAt = Instant.now().plusMillis(backoffMillis(attempts));
        GenerationTask saved = save(task, task.status(), task.providerTaskId(), task.candidates(), null, null,
                attempts, nextAttemptAt);
        if (saved.status() != task.status()) {
            // 重排期写入被并发终态吸收：副作用只跟随实际落库状态。
            return absorbedByConcurrentTerminal(task, saved);
        }
        log.warn("generation executor: task {} transient failure (attempt {}/{}), next attempt {}: {}",
                task.taskId(), attempts, maxAttempts, nextAttemptAt, failure.code());
        return saved;
    }

    /** 有上限的指数退避:第 1 次用 base,之后逐次翻倍,封顶 max。 */
    private long backoffMillis(int attempts) {
        long delay = baseBackoffMs;
        for (int i = 1; i < attempts; i++) {
            if (delay >= maxBackoffMs) break;
            delay = Math.min(delay * 2, maxBackoffMs);
        }
        return Math.min(delay, maxBackoffMs);
    }

    /**
     * 并发终态抢先落库时 save 被吸收：行保持首个终态，资金收尾与下游通知只按
     * 实际落库状态执行——取消行退款+取消通知，成功行幂等结算（不产生第二次动作）。
     */
    private GenerationTask absorbedByConcurrentTerminal(GenerationTask task, GenerationTask saved) {
        billing.settleForTerminal(saved);
        if (saved.status() == GenerationTaskStatus.CANCELLED) {
            effects.notifyCancelled(saved);
        } else {
            effects.wakeAgent(saved,
                    effects.taskResult(saved, saved.status(), saved.candidates(), saved.error()));
        }
        return saved;
    }

    /**
     * 执行超时判定（B2）：纯排队积压（QUEUED 且尚未首次提交）绝不计超时；其余非终态以
     * {@code updatedAt} 为锚（QUEUED→SUBMITTED→RUNNING 推进才更新 updatedAt，无状态变化的
     * poll 不写库），把排队等待排除在真实执行窗口之外。
     */
    private boolean expired(GenerationTask task, int maxAgeMinutes) {
        if (task.status() == GenerationTaskStatus.QUEUED && task.attemptCount() == 0) {
            return false;
        }
        Instant anchor = task.updatedAt() != null ? task.updatedAt() : task.createdAt();
        return anchor != null && Duration.between(anchor, Instant.now()).toMinutes() >= maxAgeMinutes;
    }

    private void fail(GenerationTask task, String code, String message) {
        fail(task, code, message, null, null);
    }

    private void fail(GenerationTask task, String code, String message, GenerationFailureCategory category,
                      Map<String, Object> providerContext) {
        fail(task, code, message, category, providerContext, task.attemptCount());
    }

    private void fail(GenerationTask task, String code, String message, GenerationFailureCategory category,
                      Map<String, Object> providerContext, int attempts) {
        try {
            GenerationError error = new GenerationError(code, message, false, category, providerContext);
            GenerationTask saved = save(task, GenerationTaskStatus.FAILED, task.providerTaskId(),
                    task.candidates(), error, Instant.now(), attempts, null);
            if (saved.status() != GenerationTaskStatus.FAILED) {
                // 并发终态先行（如取消吸收本写入）：副作用只跟随实际落库状态。
                absorbedByConcurrentTerminal(task, saved);
                return;
            }
            billing.refund(task.taskId());
            effects.notifyComposerFailure(saved, code, message);
            effects.wakeAgent(saved, effects.taskResult(saved, saved.status(), saved.candidates(), saved.error()));
        } catch (Exception exception) {
            log.warn("generation executor: cannot persist failure for {}: {}", task.taskId(), exception.toString());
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

    /** 落库即广播：SSE 订阅方拿到的快照与 REST get 响应同型。 */
    private GenerationTask save(GenerationTask task, GenerationTaskStatus status, String providerTaskId,
                                List<GenerationCandidate> candidates, GenerationError error, Instant completedAt,
                                int attemptCount, Instant nextAttemptAt) {
        GenerationTask saved = repository.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(),
                task.model(), task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(),
                task.reuseFingerprint(), task.requestPayloadJson(), task.ownerUserId(), status, providerTaskId,
                candidates == null ? List.of() : candidates, error, task.createdAt(), Instant.now(), completedAt,
                attemptCount, nextAttemptAt));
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
