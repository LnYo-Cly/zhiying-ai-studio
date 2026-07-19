package io.github.lnyocly.zhiying.generation.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.GenerationProblem;
import io.github.lnyocly.zhiying.generation.api.GenerationRequest;
import io.github.lnyocly.zhiying.generation.api.GenerationTaskResponse;
import io.github.lnyocly.zhiying.generation.domain.GenerationTask;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;
import io.github.lnyocly.zhiying.generation.persistence.GenerationTaskRepository;
import io.github.lnyocly.zhiying.ops.application.AuditLogService;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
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
public class GenerationTaskService {

    private static final String REQUEST_SCHEMA = "generation-request.v1";
    private static final Set<String> SUPPORTED_MODELS = Set.of("seedance", "kling");

    private final GenerationTaskRepository repository;
    private final ObjectMapper objectMapper;
    private final FeatureFlagService featureFlags;
    private final AuditLogService audit;

    public GenerationTaskService(
            GenerationTaskRepository repository,
            ObjectMapper objectMapper,
            FeatureFlagService featureFlags,
            AuditLogService audit
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.featureFlags = featureFlags;
        this.audit = audit;
    }

    // ponytail: JVM lock keeps the in-memory scaffold idempotent; the PostgreSQL unique key covers multi-instance deployments.
    public synchronized GenerationTaskResponse create(GenerationRequest request, String headerKey) {
        if (!featureFlags.enabled(FeatureFlagService.GENERATION_API)) {
            audit.record(null, "generation.create", request.projectId(), "denied");
            throw problem(HttpStatus.LOCKED, "generation_api_disabled", "生成 API 已临时关闭", false);
        }
        validateHeaderKey(request, headerKey);
        validateCanonicalPackage(request);

        String fingerprint = fingerprint(request);
        GenerationTask existing = repository.findByIdempotency(request.projectId(), request.idempotencyKey())
                .orElse(null);
        if (existing != null) {
            if (!existing.requestFingerprint().equals(fingerprint)) {
                throw problem(HttpStatus.CONFLICT, "generation_idempotency_conflict", "幂等键已用于另一份请求", false);
            }
            return existing.toResponse();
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
                GenerationTaskStatus.QUEUED,
                null,
                List.of(),
                null,
                now,
                now,
                null
        );
        GenerationTaskResponse response = repository.save(task).toResponse();
        audit.record(null, "generation.create", task.taskId(), "success");
        return response;
    }

    public GenerationTaskResponse get(String taskId) {
        return repository.findById(taskId)
                .map(GenerationTask::toResponse)
                .orElseThrow(() -> problem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在", false));
    }

    private void validateHeaderKey(GenerationRequest request, String headerKey) {
        if (headerKey != null && !headerKey.equals(request.idempotencyKey())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "Idempotency-Key 必须与请求体一致", false);
        }
    }

    private void validateCanonicalPackage(GenerationRequest request) {
        if (!REQUEST_SCHEMA.equals(request.schemaVersion())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "不支持的 generation request schema", false);
        }
        if (!SUPPORTED_MODELS.contains(request.model())) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "generation_invalid_reference", "M1 只支持 seedance 或 kling", false);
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

    private String fingerprint(GenerationRequest request) {
        try {
            String canonical = request.schemaVersion() + "\n"
                    + request.projectId() + "\n"
                    + request.idempotencyKey() + "\n"
                    + request.model() + "\n"
                    + request.candidateCount() + "\n"
                    + objectMapper.writeValueAsString(request.referencePackage());
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成请求指纹", exception);
        }
    }

    private GenerationProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new GenerationProblem(status, code, message, retryable);
    }

}
