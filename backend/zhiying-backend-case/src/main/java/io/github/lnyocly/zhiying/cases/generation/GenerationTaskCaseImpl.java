package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class GenerationTaskCaseImpl implements IGenerationTaskCase {

    /**
     * Fallback when an agent intent carries no model id: the single enabled video model
     * post-V60. No legacy alias vocabulary — unknown ids are rejected by validation.
     */
    static final String DEFAULT_AGENT_VIDEO_MODEL = "agnes-video-2.5-flash";
    private static final int IDEMPOTENCY_LOCK_STRIPES = 64;

    private final GenerationTaskRepository repository;
    private final ObjectMapper objectMapper;
    private final FeatureFlagCaseImpl featureFlags;
    private final AuditLogCaseImpl audit;
    private final ModelCatalogRepository modelCatalog;
    private final CurrentUserPort currentUser;
    private final GenerationJobQueue jobQueue;
    private final GenerationEventBus eventBus;
    /** 输入/产物的服务端内容身份解析(归属校验后的内容哈希 + 仍可用对象元数据)。 */
    private final AssetContentReader assetContent;
    private final GenerationBilling billing;
    /** 终态下游通知(composer/agent)——取消入口与 worker 共用同一套副作用。 */
    private final GenerationTerminalEffects effects;
    /** 死信集合查询/重放：委托给同包协作类,只走本类的创建与视图入口。 */
    private final GenerationDeadLetters deadLetters;
    /** generation-request.v1 校验与 loose→strict 归一——指纹/持久化前置步骤。 */
    private final GenerationRequestNormalizer normalizer;
    /** C3：视频生成的项目策略守卫；null 只在既有单测的兼容 wiring 里出现。 */
    private final ProjectAccessGuard accessGuard;
    /**
     * 按 (projectId, idempotencyKey) 分段锁替代旧的全局 synchronized：
     * 同一幂等键在本实例内的并发双击不会产生冗余冻结/退款，不同用户/镜头在 JDK 25 虚拟线程下完全并行；
     * 跨实例并发由数据库唯一约束 + insertIfAbsent(ON CONFLICT DO NOTHING) 兜底。
     */
    private final ReentrantLock[] idempotencyLocks = createLockStripes();

    public GenerationTaskCaseImpl(
            GenerationTaskRepository repository,
            ObjectMapper objectMapper,
            FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit,
            ModelCatalogRepository modelCatalog,
            CurrentUserPort currentUser,
            GenerationJobQueue jobQueue,
            GenerationEventBus eventBus,
            AssetContentReader assetContent,
            GenerationBilling billing,
            GenerationTerminalEffects effects
    ) {
        this(repository, objectMapper, featureFlags, audit, modelCatalog, currentUser, jobQueue, eventBus,
                assetContent, billing, effects, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public GenerationTaskCaseImpl(
            GenerationTaskRepository repository,
            ObjectMapper objectMapper,
            FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit,
            ModelCatalogRepository modelCatalog,
            CurrentUserPort currentUser,
            GenerationJobQueue jobQueue,
            GenerationEventBus eventBus,
            AssetContentReader assetContent,
            GenerationBilling billing,
            GenerationTerminalEffects effects,
            ProjectAccessGuard accessGuard
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.featureFlags = featureFlags;
        this.audit = audit;
        this.modelCatalog = modelCatalog;
        this.currentUser = currentUser;
        this.jobQueue = jobQueue;
        this.eventBus = eventBus;
        this.assetContent = assetContent;
        this.billing = billing;
        this.effects = effects;
        this.accessGuard = accessGuard;
        this.deadLetters = new GenerationDeadLetters(repository, objectMapper, this);
        this.normalizer = new GenerationRequestNormalizer(objectMapper, modelCatalog);
    }

    public GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey) {
        return createWithReuse(request, headerKey, currentUser.userId()).task();
    }

    @Override
    public GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey,
                                            String ownerUserId) {
        return createWithReuse(request, headerKey, ownerUserId).task();
    }

    /**
     * W4b 复用感知创建:命中既有产物时同时返回其持久化文件,供 composer 桥等带逐提交终态
     * 契约的调用方在无队列、无 provider 的前提下同步收尾。
     */
    @Override
    public GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey,
                                              String ownerUserId) {
        return createWithReuse(request, headerKey, ownerUserId, GenerationChargeOwner.TASK);
    }

    /**
     * {@inheritDoc}
     * 计费顺序是契约:幂等/复用判定先于冻结,冻结先于落行与入队——缓存命中与幂等重放
     * 永不产生资金行;冻结失败(402/凭据未就绪)时不存在任务行、不消耗额度、不会入队。
     */
    @Override
    public GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey,
                                              String ownerUserId,
                                              GenerationChargeOwner chargeOwner) {
        return createWithReuseInternal(request, headerKey, ownerUserId, chargeOwner, true);
    }

    private GenerationCreation createWithReuseInternal(GenerationRequestDTO request, String headerKey,
                                                       String ownerUserId, GenerationChargeOwner chargeOwner,
                                                       boolean enqueue) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) {
            audit.record(null, "generation.create", request.projectId(), "denied");
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        validateHeaderKey(request, headerKey);
        normalizer.normalizeAndValidate(request);
        // C3：视频生成受项目策略约束；异步 worker 传 ownerUserId，无角色关系的合成项目放行。
        if (accessGuard != null && normalizer.isVideoModel(request.model())) {
            accessGuard.requireVideoGenerationAllowedIfMember(request.projectId(), ownerUserId);
        }

        String fingerprint = fingerprint(request);
        GenerationTask createdTask;
        ReentrantLock keyLock = idempotencyLock(request.projectId(), request.idempotencyKey());
        keyLock.lock();
        try {
            GenerationTask existing = repository.findByIdempotency(request.projectId(), request.idempotencyKey())
                    .orElse(null);
            if (existing != null) {
                return existingOrConflict(existing, fingerprint);
            }

            // W4b 产物复用:同 project+user 下指纹命中的成功产物直接返回,不入队、不调 provider。
            // 指纹只收归属资产的内容哈希(服务端解析);解析不了的输入保守 miss,绝不退回 URL 比较。
            String reuseFingerprint = GenerationReuseFingerprint
                    .compute(objectMapper, request,
                            (assetId, assetFileId) -> assetContent.ownedContentHash(
                                    request.projectId(), ownerUserId, assetId, assetFileId))
                    .orElse(null);
            if (reuseFingerprint != null) {
                GenerationTask reusable = repository
                        .findReusable(request.projectId(), ownerUserId, reuseFingerprint)
                        .filter(this::hasReusableOutput)
                        .orElse(null);
                if (reusable != null) {
                    return new GenerationCreation(toResponse(reusable), reusableOutput(reusable));
                }
            }

            Instant now = Instant.now();
            JsonNode shot = request.referencePackage().get("shot");
            GenerationTask task = new GenerationTask("gen_" + UUID.randomUUID(), request.projectId(),
                    shot.get("id").asText(), request.model(), request.candidateCount(),
                    request.idempotencyKey(), fingerprint, reuseFingerprint, writeRequestPayload(request),
                    ownerUserId, GenerationTaskStatus.QUEUED, null, List.of(), null, now, now, null, 0, null);
            if (chargeOwner == GenerationChargeOwner.TASK) {
                billing.freezeForNewTask(task);
            }
            boolean inserted;
            try {
                inserted = repository.insertIfAbsent(task);
            } catch (RuntimeException failure) {
                if (chargeOwner == GenerationChargeOwner.TASK) {
                    billing.refund(task.taskId());
                }
                throw failure;
            }
            if (!inserted) {
                if (chargeOwner == GenerationChargeOwner.TASK) {
                    billing.refund(task.taskId());
                }
                GenerationTask raced = repository.findByIdempotency(request.projectId(), request.idempotencyKey())
                        .orElseThrow(() -> problem(HttpStatus.CONFLICT, "generation_idempotency_conflict",
                                "幂等键已被并发请求占用", false));
                return existingOrConflict(raced, fingerprint);
            }
            createdTask = task;
        } finally {
            keyLock.unlock();
        }
        // 主 API 只编排：落库 + 入队，执行由独立 worker 消费。批审批在事务内落行，
        // 入队由调用方在事务提交后统一执行，避免 worker 在提交前看不到行。
        if (enqueue) {
            jobQueue.enqueue(createdTask.taskId());
        }
        audit.record(null, "generation.create", createdTask.taskId(), "success");
        return new GenerationCreation(toResponse(createdTask), null);
    }

    private GenerationCreation existingOrConflict(GenerationTask existing, String fingerprint) {
        if (!existing.requestFingerprint().equals(fingerprint)) {
            throw problem(HttpStatus.CONFLICT, "generation_idempotency_conflict", "幂等键已用于另一份请求", false);
        }
        return new GenerationCreation(toResponse(existing), null);
    }

    private ReentrantLock idempotencyLock(String projectId, String idempotencyKey) {
        int stripe = Math.floorMod(Objects.hash(projectId, idempotencyKey), IDEMPOTENCY_LOCK_STRIPES);
        return idempotencyLocks[stripe];
    }

    private static ReentrantLock[] createLockStripes() {
        ReentrantLock[] stripes = new ReentrantLock[IDEMPOTENCY_LOCK_STRIPES];
        for (int i = 0; i < stripes.length; i++) {
            stripes[i] = new ReentrantLock();
        }
        return stripes;
    }


    /**
     * Agent tool entry: build a minimal valid package from a free-form prompt.
     * Catalog model ids pass through verbatim so routing can pick the right upstream.
     *
     * <p>{@code intentKey} must be stable for one logical intent so replaying the same
     * agent turn reuses the existing task instead of queueing a duplicate.
     */
    public GenerationTaskResponseDTO createFromAgentIntent(
            String projectId,
            String modelId,
            String prompt,
            String aspectRatio,
            String intentKey
    ) {
        return createFromAgentIntentWithReuse(projectId, modelId, prompt, aspectRatio, intentKey).task();
    }

    /**
     * Agent 入口的复用感知变体:命中时任务已终态,没有后续 worker 投递——调用方
     * (审批交付 + 工具执行)必须用返回的终态快照同步收尾,而不是挂 ASYNC_OPERATION wait。
     */
    public GenerationCreation createFromAgentIntentWithReuse(
            String projectId,
            String modelId,
            String prompt,
            String aspectRatio,
            String intentKey
    ) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) {
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        GenerationRequestDTO request = GenerationIntentPackages.singleRequest(
                objectMapper, projectId, modelId, prompt, aspectRatio, intentKey);
        return createWithReuse(request, request.idempotencyKey(), currentUser.userId());
    }

    /**
     * Batch item creation: the caller has already run preflight and the approval
     * transaction owns commit/queueing. Freeze still happens here, before the row,
     * so one failed item aborts the whole outer transaction with no task persisted.
     */
    public GenerationCreation createFromAgentIntentForBatch(
            String projectId,
            String modelId,
            String prompt,
            Map<String, Object> spec,
            List<Map<String, Object>> references,
            String intentKey,
            boolean enqueue
    ) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) {
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        GenerationRequestDTO request = GenerationIntentPackages.batchRequest(
                objectMapper, projectId, modelId, prompt, spec, references, intentKey);
        return createWithReuseInternal(request, request.idempotencyKey(), currentUser.userId(),
                GenerationChargeOwner.TASK, enqueue);
    }

    public GenerationTaskResponseDTO get(String taskId) {
        GenerationTask task = repository.findById(taskId).orElse(null);
        // 他人任务一律 404（不泄露存在性）；历史无 owner 行视为遗留共享数据放行
        if (task == null || (task.ownerUserId() != null && !task.ownerUserId().equals(currentUser.userId()))) {
            throw problem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在", false);
        }
        return toResponse(task);
    }

    @Override
    public GenerationTaskAdminPageResponseDTO listAdmin(String projectId, String status, String origin,
                                                        int limit, int offset) {
        int pageSize = Math.min(Math.max(limit <= 0 ? 50 : limit, 1), 200);
        int from = Math.max(0, offset);
        List<GenerationTaskResponseDTO> items = repository.listAdmin(from, pageSize,
                        blankToNull(projectId), blankToNull(status), blankToNull(origin))
                .stream().map(this::toResponse).toList();
        long total = repository.countAdmin(blankToNull(projectId), blankToNull(status), blankToNull(origin));
        return new GenerationTaskAdminPageResponseDTO(items, total, from, pageSize);
    }

    @Override
    public List<GenerationTaskResponseDTO> listByIntentNeedle(String projectId, String needle, int limit) {
        int pageSize = Math.min(Math.max(limit <= 0 ? 200 : limit, 1), 500);
        return repository.listByIntentNeedle(projectId, needle, pageSize).stream()
                .map(this::toResponse).toList();
    }

    @Override
    public List<GenerationTaskResponseDTO> listEpisodeShots(String projectId, int limit) {
        int pageSize = Math.min(Math.max(limit <= 0 ? 500 : limit, 1), 2000);
        return repository.listEpisodeShots(projectId, pageSize).stream()
                .map(this::toResponse).toList();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public void cancel(String taskId) {
        // 归属校验与 get() 相同：他人任务一律 404，不泄露存在性（HTTP /cancel 端点语义）。
        GenerationTask current = repository.findById(taskId).orElse(null);
        if (current == null || (current.ownerUserId() != null
                && !current.ownerUserId().equals(currentUser.userId()))) {
            throw problem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在", false);
        }
        doCancel(taskId);
    }

    @Override
    public void cancelAsAdmin(String taskId) {
        doCancel(taskId);
    }

    @Override
    public List<GenerationTaskResponseDTO> listDeadLetters(int limit) {
        return deadLetters.list(limit);
    }

    /** 管理员显式重放死信：语义集中在 {@link GenerationDeadLetters}；原行不可变。 */
    @Override
    public GenerationCreation replayAsAdmin(String taskId) {
        return deadLetters.replay(taskId);
    }

    private void doCancel(String taskId) {
        repository.cancel(taskId);
        repository.findById(taskId).ifPresent(stored -> {
            // 资金动作只认实际落库终态：取消未生效（worker 已先存 SUCCEEDED）时
            // 按成功结算,绝不退成功单；CANCELLED 行才退款，且立即触发下游收尾,
            // 不依赖 worker 收到队列消息（composer 提交与 agent 等待同样需要闭环）。
            billing.settleForTerminal(stored);
            if (stored.status() == GenerationTaskStatus.CANCELLED) {
                effects.notifyCancelled(stored);
            }
            // 广播实际落库终态：SSE 订阅方立即收到首个终态快照。
            try {
                eventBus.publish(taskId, objectMapper.writeValueAsString(toResponse(stored)));
            } catch (Exception ignored) {
                // 事件可丢：订阅方断开重连会先查终态
            }
        });
    }

    /**
     * SSE 事件流：先出当前快照（终态则直接交付），非终态挂事件订阅。
     * 复用 get() 的归属校验——他人任务一律 404 不泄露存在性。
     */
    @Override
    public GenerationEventStream streamEvents(String taskId, java.util.function.Consumer<String> listener) {
        GenerationTask task = repository.findById(taskId).orElse(null);
        if (task == null || (task.ownerUserId() != null && !task.ownerUserId().equals(currentUser.userId()))) {
            throw problem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在", false);
        }
        if (task.status().isTerminal()) {
            return new GenerationEventStream(toResponse(task), true, null);
        }
        // 先挂订阅再复读终态：消除「读出非终态 → worker/cancel 落终态并广播 → 再订阅」窗口丢终态事件。
        AutoCloseable liveUpdates = eventBus.subscribe(taskId, listener);
        GenerationTask latest = repository.findById(taskId).orElse(task);
        if (latest.status().isTerminal()) {
            closeQuietly(liveUpdates);
            return new GenerationEventStream(toResponse(latest), true, null);
        }
        return new GenerationEventStream(toResponse(latest), false, liveUpdates);
    }

    private static void closeQuietly(AutoCloseable closeable) {
        if (closeable == null) return;
        try {
            closeable.close();
        } catch (Exception ignored) {
            // 释放已无需维持的订阅句柄
        }
    }

    private void validateHeaderKey(GenerationRequestDTO request, String headerKey) {
        if (headerKey != null && !headerKey.equals(request.idempotencyKey())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "Idempotency-Key 必须与请求体一致", false);
        }
    }

    private String fingerprint(GenerationRequestDTO request) {
        try {
            String canonical = request.schemaVersion() + "\n"
                    + request.projectId() + "\n"
                    + request.idempotencyKey() + "\n"
                    + request.model() + "\n"
                    + request.candidateCount() + "\n"
                    + objectMapper.writeValueAsString(request.referencePackage());
            return HexFormat.of().formatHex(sha256(canonical));
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成请求指纹", exception);
        }
    }

    private String writeRequestPayload(GenerationRequestDTO request) {
        try {
            return objectMapper.writeValueAsString(request);
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化生成请求", exception);
        }
    }

    /**
     * 复用只认「成功、已持久化、且仍可用」的产物:候选必须是 storage:// 形态、带转存时
     * 记录的内容哈希,且该哈希对应的对象行仍然 ready——引用计数删除后对象行消失,自然 miss。
     * 转存失败保留的 provider URL 会过期,一律不复用。
     */
    private boolean hasReusableOutput(GenerationTask task) {
        if (task.status() != GenerationTaskStatus.SUCCEEDED || task.candidates().isEmpty()) {
            return false;
        }
        for (GenerationCandidate candidate : task.candidates()) {
            if (candidate.videoUri() == null || !candidate.videoUri().startsWith("storage://")) {
                return false;
            }
            if (assetContent.availableStoredFile(candidate.contentHash()) == null) {
                return false;
            }
        }
        return true;
    }

    /** 命中行的持久化产物文件(对象元数据),供调用方登记/链接到自己的逐提交结果。 */
    private StorageService.StoredFile reusableOutput(GenerationTask task) {
        return assetContent.availableStoredFile(task.candidates().get(0).contentHash());
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception exception) {
            throw new IllegalStateException("SHA-256 不可用", exception);
        }
    }

    private GenerationProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new GenerationProblem(status, code, message, retryable);
    }

    private GenerationTaskResponseDTO toResponse(GenerationTask task) {
        return GenerationTaskViews.toResponse(task);
    }

}
