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
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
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

    public GenerationTaskCaseImpl(
            GenerationTaskRepository repository,
            ObjectMapper objectMapper,
            FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit,
            ModelCatalogRepository modelCatalog,
            CurrentUserPort currentUser,
            GenerationJobQueue jobQueue,
            GenerationEventBus eventBus
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.featureFlags = featureFlags;
        this.audit = audit;
        this.modelCatalog = modelCatalog;
        this.currentUser = currentUser;
        this.jobQueue = jobQueue;
        this.eventBus = eventBus;
    }

    // ponytail: JVM lock keeps the in-memory scaffold idempotent; the PostgreSQL unique key covers multi-instance deployments.
    public synchronized GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey) {
        return create(request, headerKey, currentUser.userId());
    }

    @Override
    public synchronized GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey,
                                                         String ownerUserId) {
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
            return toResponse(existing);
        }

        Instant now = Instant.now();
        JsonNode shot = request.referencePackage().get("shot");
        GenerationTask task = new GenerationTask(
                "gen_" + UUID.randomUUID(),
                request.projectId(),
                shot.get("id").asText(),
                request.model(),
                request.candidateCount(),
                request.idempotencyKey(),
                fingerprint,
                writeRequestPayload(request),
                ownerUserId,
                GenerationTaskStatus.QUEUED,
                null,
                List.of(),
                null,
                now,
                now,
                null
        );
        GenerationTask saved = repository.save(task);
        // 主 API 只编排：落库 + 入队，执行由独立 worker 消费。
        jobQueue.enqueue(saved.taskId());
        GenerationTaskResponseDTO response = toResponse(saved);
        audit.record(null, "generation.create", task.taskId(), "success");
        return response;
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
        return create(request, idem);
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
     * 画布端只产出 {@code looseReferences[{id,type,uri}]}，而视频网关消费的是
     * {@code references[{url,refType}]}。在校验后、指纹前做一次 loose→strict 归一，
     * 使持久化 payload 与指纹都包含映射结果（后端一处修复，前端不动）。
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
