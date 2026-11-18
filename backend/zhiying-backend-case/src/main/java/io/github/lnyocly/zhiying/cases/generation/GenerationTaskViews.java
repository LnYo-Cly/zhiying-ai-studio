package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationErrorDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskKeys;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * generation-task.v1 响应快照与 agent 终态交付载荷的唯一映射处：REST 响应、SSE 事件
 * 与 agent 唤醒（异步投递/复用命中同步收尾）共用同一形状。
 */
public final class GenerationTaskViews {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final int MAX_PROMPT_CHARS = 240;
    private static final int MAX_REFERENCE_URIS = 8;
    private static final List<String> REFERENCE_ARRAYS = List.of("references", "images", "videos", "inputAssets");
    private static final List<String> URI_FIELDS = List.of("url", "uri", "videoUri", "imageUri", "assetUri");
    private static final String INLINE_MEDIA = "[inline-media]";

    private GenerationTaskViews() {
    }

    static GenerationTaskResponseDTO toResponse(GenerationTask task) {
        return toResponse(task, task.status(), task.candidates(), task.error());
    }

    static GenerationTaskResponseDTO toResponse(GenerationTask task, GenerationTaskStatus status,
                                                List<GenerationCandidate> candidates, GenerationError error) {
        List<GenerationCandidateResponseDTO> candidateViews = candidates == null ? List.of()
                : candidates.stream().map(GenerationTaskViews::toResponse).toList();
        JsonNode referencePackage = referencePackage(task.requestPayloadJson());
        return new GenerationTaskResponseDTO(
                "generation-task.v1",
                task.taskId(),
                task.projectId(),
                task.shotId(),
                task.model(),
                status.value(),
                task.candidateCount(),
                task.providerTaskId(),
                candidateViews,
                error == null ? null : toResponse(error),
                task.createdAt(),
                task.updatedAt(),
                task.completedAt(),
                task.attemptCount(),
                GenerationTaskKeys.originOf(task.idempotencyKey()),
                GenerationTaskKeys.intentKeyOf(task.idempotencyKey()),
                task.ownerUserId(),
                promptSummary(referencePackage),
                referenceUris(referencePackage)
        );
    }

    /** The persisted GenerationRequestDTO may be absent or corrupt on legacy/replayed rows. */
    private static JsonNode referencePackage(String requestPayloadJson) {
        if (requestPayloadJson == null || requestPayloadJson.isBlank()) return null;
        try {
            JsonNode root = JSON.readTree(requestPayloadJson);
            JsonNode referencePackage = root == null ? null : root.path("referencePackage");
            return referencePackage != null && referencePackage.isObject() ? referencePackage : null;
        } catch (JsonProcessingException invalid) {
            return null;
        }
    }

    /** 活动流/提醒用：提示词短摘要（按 maxChars 截断，无提示词返回 null）。 */
    public static String promptExcerpt(String requestPayloadJson, int maxChars) {
        String summary = promptSummary(referencePackage(requestPayloadJson));
        if (summary == null) return null;
        if (maxChars <= 0 || summary.length() <= maxChars) return summary;
        return summary.substring(0, maxChars - 1) + "…";
    }

    /** 管理端列表只展示折叠后的摘要；空白提示词不外泄空串，统一为 null。 */
    private static String promptSummary(JsonNode referencePackage) {
        if (referencePackage == null) return null;
        String text = firstText(referencePackage, "prompt", "text");
        if (text == null) text = firstText(referencePackage.path("shot"), "prompt", "text");
        if (text == null) return null;
        String collapsed = text.replaceAll("[\\s\\u3000]+", " ").trim();
        if (collapsed.isEmpty()) return null;
        return collapsed.length() <= MAX_PROMPT_CHARS
                ? collapsed
                : collapsed.substring(0, MAX_PROMPT_CHARS - 1) + "…";
    }

    private static String firstText(JsonNode node, String... fields) {
        for (String field : fields) {
            JsonNode value = node.path(field);
            if (value.isTextual() && !value.asText().isBlank()) return value.asText();
        }
        return null;
    }

    /** 只取公开 URI 或资产标识；data: base64 只留占位，避免撑爆管理端列表响应。 */
    private static List<String> referenceUris(JsonNode referencePackage) {
        if (referencePackage == null) return List.of();
        Set<String> uris = new LinkedHashSet<>();
        for (String field : REFERENCE_ARRAYS) {
            JsonNode array = referencePackage.path(field);
            if (!array.isArray()) continue;
            for (JsonNode reference : array) {
                if (uris.size() >= MAX_REFERENCE_URIS) return List.copyOf(uris);
                String uri = referenceUri(reference);
                if (uri != null) uris.add(uri);
            }
        }
        return List.copyOf(uris);
    }

    private static String referenceUri(JsonNode reference) {
        if (reference.isTextual()) return cleanUri(reference.asText());
        if (!reference.isObject()) return null;
        for (String field : URI_FIELDS) {
            String uri = cleanUri(reference.path(field).asText(""));
            if (uri != null) return uri;
        }
        String assetId = cleanUri(reference.path("assetId").asText(""));
        return assetId == null ? null : "asset:" + assetId;
    }

    private static String cleanUri(String raw) {
        if (raw == null) return null;
        String value = raw.trim();
        if (value.isEmpty()) return null;
        if (value.regionMatches(true, 0, "data:", 0, 5)) return INLINE_MEDIA;
        return value;
    }


    /**
     * Agent 终态交付载荷：异步唤醒（{@code deliverAsyncOperationResult}）与复用命中时的同步
     * 收尾（工具直接 completed）必须下发同一形状，调用方才能不区分来源地继续回合。
     */
    public static Map<String, Object> agentResult(GenerationTaskResponseDTO task) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", "succeeded".equals(task.status()));
        out.put("status", task.status());
        out.put("taskId", task.taskId());
        List<Map<String, Object>> items = new ArrayList<>();
        if (task.candidates() != null) {
            for (GenerationCandidateResponseDTO candidate : task.candidates()) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("candidateId", candidate.candidateId());
                item.put("videoUrl", candidate.videoUri());
                item.put("thumbnailUri", candidate.thumbnailUri());
                item.put("durationMs", candidate.durationMs());
                items.add(item);
            }
        }
        out.put("candidates", items);
        if (task.error() != null) {
            out.put("error", Map.of("code", task.error().code(), "message", task.error().message()));
        }
        return out;
    }

    private static GenerationCandidateResponseDTO toResponse(GenerationCandidate candidate) {
        return new GenerationCandidateResponseDTO(
                candidate.candidateId(),
                candidate.status().value(),
                candidate.videoUri(),
                candidate.thumbnailUri(),
                candidate.tailFrameUri(),
                candidate.durationMs(),
                candidate.model(),
                candidate.providerMetadata()
        );
    }

    private static GenerationErrorDTO toResponse(GenerationError error) {
        return new GenerationErrorDTO(error.code(), error.message(), error.retryable(),
                error.category() == null ? null : error.category().name(), error.providerContext());
    }
}
