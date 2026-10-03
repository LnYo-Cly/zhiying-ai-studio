package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class GenerationTaskCaseImpl implements IGenerationTaskCase {

    private static final String REQUEST_SCHEMA = "generation-request.v1";
    /**
     * Fallback when an agent intent carries no model id: the single enabled video model
     * post-V60. No legacy alias vocabulary — unknown ids are rejected by validation.
     */
    private static final String DEFAULT_AGENT_VIDEO_MODEL = "agnes-video-2.5-flash";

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
            GenerationBilling billing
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
    }

    // ponytail: JVM lock keeps the in-memory scaffold idempotent; the PostgreSQL unique key covers multi-instance deployments.
    public synchronized GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey) {
        return createWithReuse(request, headerKey, currentUser.userId()).task();
    }

    @Override
    public synchronized GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey,
                                                         String ownerUserId) {
        return createWithReuse(request, headerKey, ownerUserId).task();
    }

    /**
     * W4b 复用感知创建:命中既有产物时同时返回其持久化文件,供 composer 桥等带逐提交终态
     * 契约的调用方在无队列、无 provider 的前提下同步收尾。
     */
    @Override
    public synchronized GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey,
                                                           String ownerUserId) {
        return createWithReuse(request, headerKey, ownerUserId, GenerationChargeOwner.TASK);
    }

    /**
     * {@inheritDoc}
     * 计费顺序是契约:幂等/复用判定先于冻结,冻结先于落行与入队——缓存命中与幂等重放
     * 永不产生资金行;冻结失败(402/凭据未就绪)时不存在任务行、不消耗额度、不会入队。
     */
    @Override
    public synchronized GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey,
                                                           String ownerUserId,
                                                           GenerationChargeOwner chargeOwner) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) {
            audit.record(null, "generation.create", request.projectId(), "denied");
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        validateHeaderKey(request, headerKey);
        validateCanonicalPackage(request);
        mapLooseReferencesToStrict(request.referencePackage());
        applyDefaultResolution(request);

        String fingerprint = fingerprint(request);
        GenerationTask existing = repository.findByIdempotency(request.projectId(), request.idempotencyKey())
                .orElse(null);
        if (existing != null) {
            if (!existing.requestFingerprint().equals(fingerprint)) {
                throw problem(HttpStatus.CONFLICT, "generation_idempotency_conflict", "幂等键已用于另一份请求", false);
            }
            return new GenerationCreation(toResponse(existing), null);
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
        GenerationTask saved;
        try {
            saved = repository.save(task);
        } catch (RuntimeException failure) {
            billing.refund(task.taskId());
            throw failure;
        }
        // 主 API 只编排：落库 + 入队，执行由独立 worker 消费。
        jobQueue.enqueue(saved.taskId());
        audit.record(null, "generation.create", task.taskId(), "success");
        return new GenerationCreation(toResponse(saved), null);
    }


    /**
     * Agent tool entry: build a minimal valid package from a free-form prompt.
     * Catalog model ids pass through verbatim so routing can pick the right upstream.
     *
     * <p>{@code intentKey} must be stable for one logical intent so replaying the same
     * agent turn reuses the existing task instead of queueing a duplicate.
     */
    public synchronized GenerationTaskResponseDTO createFromAgentIntent(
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
    public synchronized GenerationCreation createFromAgentIntentWithReuse(
            String projectId,
            String modelId,
            String prompt,
            String aspectRatio,
            String intentKey
    ) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) {
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        String idem = "agent_" + (intentKey == null || intentKey.isBlank() ? UUID.randomUUID().toString() : intentKey);
        // Shot id is derived from the idempotency key so a replay rebuilds an identical fingerprint.
        String shotId = "shot_" + HexFormat.of()
                .formatHex(sha256(idem))
                .substring(0, 16);

        ObjectNode shot = objectMapper.createObjectNode();
        shot.put("id", shotId);
        shot.put("prompt", prompt == null || prompt.isBlank() ? "agent generation" : prompt);
        shot.put("targetSeconds", 5);
        if (aspectRatio != null && !aspectRatio.isBlank()) {
            shot.put("aspectRatio", aspectRatio);
        }
        ObjectNode scene = objectMapper.createObjectNode();
        scene.set("references", objectMapper.createArrayNode());

        ObjectNode reference = objectMapper.createObjectNode();
        // 终态入库时的来源标记：poller 据此把产物登记进 Agent 资产域而非混进个人资产。
        reference.put("origin", "agent");
        reference.set("shot", shot);
        reference.set("characters", objectMapper.createArrayNode());
        reference.set("looseReferences", objectMapper.createArrayNode());
        reference.set("missingReferenceIds", objectMapper.createArrayNode());
        reference.set("scene", scene);
        reference.set("continuity", objectMapper.createObjectNode());

        GenerationRequestDTO request = new GenerationRequestDTO(
                REQUEST_SCHEMA,
                projectId == null || projectId.isBlank() ? "project_agent" : projectId,
                idem,
                mapAgentModel(modelId),
                1,
                reference
        );
        return createWithReuse(request, idem, currentUser.userId());
    }

    /**
     * Keep a catalog model id verbatim so {@code ai_model_route} can resolve its upstream.
     * Blank input falls back to the single enabled video model; retired vocabulary is not
     * translated — validation rejects it below.
     */
    private String mapAgentModel(String modelId) {
        if (modelId == null || modelId.isBlank()) return DEFAULT_AGENT_VIDEO_MODEL;
        return modelId;
    }

    /** Enabled {@code video} model in the catalog. */
    private boolean isSupportedVideoModel(String model) {
        if (model == null || model.isBlank() || modelCatalog == null) return false;
        return modelCatalog.listEnabled("video").stream()
                .anyMatch(row -> model.equals(String.valueOf(row.get("id"))));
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
    public java.util.List<GenerationTaskResponseDTO> listRecent(int limit) {
        int pageSize = Math.min(Math.max(limit <= 0 ? 50 : limit, 1), 200);
        return repository.listRecent(pageSize).stream().map(this::toResponse).toList();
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

    private void doCancel(String taskId) {
        repository.cancel(taskId);
        // 消费前取消的退款不依赖 worker 触达队列事件：行转终态即按 gen_refund 幂等退款。
        billing.refund(taskId);
        // 广播终态：SSE 订阅方立即收到 cancelled，worker 侧循环下一轮读到终态退出。
        repository.findById(taskId).ifPresent(task -> {
            try {
                eventBus.publish(taskId, objectMapper.writeValueAsString(toResponse(task)));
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
        boolean terminal = task.status().isTerminal();
        AutoCloseable liveUpdates = terminal ? null : eventBus.subscribe(taskId, listener);
        return new GenerationEventStream(toResponse(task), terminal, liveUpdates);
    }

    private void validateHeaderKey(GenerationRequestDTO request, String headerKey) {
        if (headerKey != null && !headerKey.equals(request.idempotencyKey())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "Idempotency-Key 必须与请求体一致", false);
        }
    }

    /**
     * 画布端只产出 {@code looseReferences[{id,assetId,type,uri}]}，而视频网关消费的是
     * {@code references[{url,assetId,refType}]}。在校验后、指纹前做一次 loose→strict 归一，
     * 使持久化 payload 与复用指纹都包含映射结果。{@code id} 是画布节点身份（仅用于参考去重），
     * {@code assetId} 才是归属资产身份：复用按它服务端解析内容哈希，URL 只是本次投递形态。
     * 缺 {@code assetId} 的引用（无归属资产的节点）保守 miss，绝不用节点 ID 回落为资产身份。
     */
    private void mapLooseReferencesToStrict(JsonNode referencePackage) {
        JsonNode loose = referencePackage.path("looseReferences");
        if (!loose.isArray() || loose.isEmpty()) {
            return;
        }
        ArrayNode references = referencePackage.get("references") instanceof ArrayNode existing
                ? existing
                : (ArrayNode) ((ObjectNode) referencePackage).putArray("references");
        for (JsonNode node : loose) {
            String uri = node.path("uri").asText("");
            if (uri.isBlank()) {
                continue;
            }
            String type = node.path("type").asText("");
            references.addObject()
                    .put("url", uri)
                    .put("assetId", node.path("assetId").asText(""))
                    .put("refType", type.isBlank() ? "reference" : type);
        }
    }

    /**
     * 上游方言的分辨率默认值由模型目录 metadata_json.defaultResolution 承载；
     * shot 显式给出的值优先，缺省时按模型默认注入（上游方言只收固定档位时由 catalog 声明）。
     */
    private void applyDefaultResolution(GenerationRequestDTO request) {
        JsonNode shot = request.referencePackage().get("shot");
        if (!(shot instanceof ObjectNode shotNode) || shotNode.hasNonNull("resolution") || modelCatalog == null) {
            return;
        }
        String metadata = modelCatalog.findMetadataJson(request.model());
        if (metadata == null || metadata.isBlank()) {
            return;
        }
        try {
            String resolution = objectMapper.readTree(metadata).path("defaultResolution").asText("");
            if (!resolution.isBlank()) shotNode.put("resolution", resolution);
        } catch (Exception ignored) {
            // metadata_json 非对象形态按无默认处理——显式校验已在 validateCanonicalPackage 完成
        }
    }

    private void validateCanonicalPackage(GenerationRequestDTO request) {
        if (!REQUEST_SCHEMA.equals(request.schemaVersion())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "不支持的 generation request schema", false);
        }
        if (!isSupportedVideoModel(request.model())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference",
                    "未知视频模型：" + request.model() + "（需在模型目录中启用 video 模型）", false);
        }
        JsonNode referencePackage = request.referencePackage();
        if (!referencePackage.isObject()) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "referencePackage 必须是对象", false);
        }
        JsonNode shot = referencePackage.get("shot");
        if (shot == null || !shot.isObject() || textMissing(shot, "id") || textMissing(shot, "prompt")) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "分镜必须包含 id 和 prompt", false);
        }
        JsonNode seconds = shot.get("targetSeconds");
        if (seconds == null || !seconds.canConvertToInt() || seconds.asInt() < 1 || seconds.asInt() > 15) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "targetSeconds 必须在 1 到 15 秒之间", false);
        }
        JsonNode missingReferences = referencePackage.get("missingReferenceIds");
        if (missingReferences == null || !missingReferences.isArray() || missingReferences.size() != 0) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "参考资产未完整解析", false);
        }
        validateUniqueReferenceIds(referencePackage);
    }

    private void validateUniqueReferenceIds(JsonNode referencePackage) {
        Set<String> ids = new HashSet<>();
        addReferenceArray(referencePackage.path("characters"), ids);
        JsonNode scene = referencePackage.path("scene");
        addObjectId(scene.path("background"), ids);
        addReferenceArray(scene.path("references"), ids);
        addReferenceArray(referencePackage.path("looseReferences"), ids);
        JsonNode continuity = referencePackage.path("continuity");
        addObjectId(continuity.path("incomingFrame"), ids);
        addObjectId(continuity.path("outgoingFrame"), ids);
    }

    private void addReferenceArray(JsonNode nodes, Set<String> ids) {
        if (!nodes.isArray()) {
            return;
        }
        for (JsonNode node : nodes) {
            if (node.has("references")) {
                addReferenceArray(node.path("references"), ids);
            } else {
                addObjectId(node, ids);
            }
        }
    }

    private void addObjectId(JsonNode node, Set<String> ids) {
        if (node != null && node.isObject() && node.has("id") && node.get("id").isTextual()
                && !ids.add(node.get("id").asText())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "参考资产 ID 重复", false);
        }
    }

    private boolean textMissing(JsonNode node, String field) {
        return !node.has(field) || !node.get(field).isTextual() || node.get(field).asText().isBlank();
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
