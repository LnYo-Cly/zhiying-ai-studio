package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerReferenceRequestDTO;
import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerReference;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

final class ComposerDraftMapper {
    static final Set<String> MODALITIES = Set.of("text", "image", "video", "audio");
    static final Set<String> OPERATIONS = Set.of("generate", "translate", "polish", "rewrite");
    static final Set<String> SLOTS = Set.of("reference", "first-frame", "last-frame", "image", "audio",
            "text", "style", "motion", "voice");
    private static final Set<String> PRIVATE_KEYS = Set.of(
            "apikey", "api_key", "authorization", "headers", "providerurl", "provider_url", "privateheaders");

    private final ObjectMapper objectMapper;

    ComposerDraftMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    ComposerDraft map(ComposerDraftRequestDTO request) {
        if (request == null) throw invalid("请求体不能为空。");
        String modality = normalized(request.modality());
        String nodeKind = normalized(request.nodeKind());
        String operation = normalized(request.operation());
        require("1".equals(request.schemaVersion()), "schemaVersion 必须为 1。");
        requireText(request.projectId(), "projectId");
        requireText(request.nodeId(), "nodeId");
        require(MODALITIES.contains(modality), "modality 不受支持。");
        require(modality.equals(nodeKind), "nodeKind 必须与 modality 一致。");
        require(OPERATIONS.contains(operation), "operation 不受支持。");
        requireText(request.clientRequestId(), "clientRequestId");
        require(request.clientRequestId().length() <= 160, "clientRequestId 过长。");
        require(request.references() != null, "references 不能为空。");
        require(request.parameters() != null, "parameters 不能为空。");
        rejectPrivateFields(request.parameters());

        List<ComposerReference> references = mapReferences(request.references());
        ComposerDraft draft = new ComposerDraft("1", request.projectId().trim(), request.nodeId().trim(), nodeKind,
                modality, operation, trimToNull(request.prompt()), request.richText(), references,
                trimToNull(request.modelId()), Collections.unmodifiableMap(new LinkedHashMap<>(request.parameters())),
                request.clientRequestId().trim());
        require(!meaningfulText(draft).isBlank() || !references.isEmpty(), "prompt、richText 或 references 至少提供一项。");
        return draft;
    }

    ComposerDraft mapJson(String json) {
        try {
            return map(objectMapper.readValue(json, ComposerDraftRequestDTO.class));
        } catch (Exception exception) {
            throw invalid("持久化 Composer 草稿无法恢复。");
        }
    }

    String fingerprint(ComposerDraft draft) {
        try {
            ObjectNode node = objectMapper.valueToTree(draft);
            node.remove("clientRequestId");
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(objectMapper.writeValueAsBytes(canonical(node)));
            return HexFormat.of().formatHex(digest);
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成 Composer 草稿指纹", exception);
        }
    }

    private JsonNode canonical(JsonNode node) {
        if (node.isObject()) {
            ObjectNode sorted = objectMapper.createObjectNode();
            TreeMap<String, JsonNode> fields = new TreeMap<>();
            node.properties().forEach(entry -> fields.put(entry.getKey(), canonical(entry.getValue())));
            fields.forEach(sorted::set);
            return sorted;
        }
        if (node.isArray()) {
            ArrayNode array = objectMapper.createArrayNode();
            node.forEach(item -> array.add(canonical(item)));
            return array;
        }
        return node;
    }

    String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化 Composer 数据", exception);
        }
    }

    String meaningfulText(ComposerDraft draft) {
        if (draft.prompt() != null && !draft.prompt().isBlank()) return draft.prompt().trim();
        StringBuilder text = new StringBuilder();
        appendText(draft.richText(), text);
        return text.toString().trim();
    }

    private List<ComposerReference> mapReferences(List<ComposerReferenceRequestDTO> requests) {
        List<ComposerReference> result = new ArrayList<>(requests.size());
        Set<String> ids = new HashSet<>();
        Set<Integer> ordinals = new HashSet<>();
        for (ComposerReferenceRequestDTO reference : requests) {
            require(reference != null, "reference 不能为空。");
            requireText(reference.referenceId(), "referenceId");
            requireText(reference.sourceNodeId(), "sourceNodeId");
            String sourceKind = normalized(reference.sourceNodeKind());
            String slot = normalized(reference.slot());
            require(MODALITIES.contains(sourceKind), "sourceNodeKind 不受支持。");
            require(SLOTS.contains(slot), "reference slot 不受支持。");
            require(reference.ordinal() != null && reference.ordinal() >= 1, "ordinal 必须从 1 开始。");
            require(ids.add(reference.referenceId()), "referenceId 不能重复。");
            require(ordinals.add(reference.ordinal()), "ordinal 不能重复。");
            result.add(new ComposerReference(reference.referenceId().trim(), reference.sourceNodeId().trim(),
                    sourceKind, trimToNull(reference.edgeId()), slot, reference.ordinal(), trimToNull(reference.assetId())));
        }
        return List.copyOf(result);
    }

    private void rejectPrivateFields(Object value) {
        if (value instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String key = String.valueOf(entry.getKey()).toLowerCase(Locale.ROOT);
                require(!PRIVATE_KEYS.contains(key), "parameters 不能包含 Provider 私有字段。");
                rejectPrivateFields(entry.getValue());
            }
        } else if (value instanceof Iterable<?> iterable) {
            for (Object item : iterable) rejectPrivateFields(item);
        }
    }

    private static void appendText(Object value, StringBuilder target) {
        if (value instanceof Map<?, ?> map) {
            Object text = map.get("text");
            if (text instanceof String string && !string.isBlank()) target.append(string).append('\n');
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!"text".equals(entry.getKey())) appendText(entry.getValue(), target);
            }
        } else if (value instanceof Iterable<?> iterable) {
            for (Object item : iterable) appendText(item, target);
        } else if (value instanceof JsonNode node) {
            if (node.isObject()) node.properties().forEach(entry -> appendText(entry.getValue(), target));
            else if (node.isArray()) node.forEach(item -> appendText(item, target));
            else if (node.isTextual() && !node.asText().isBlank()) target.append(node.asText()).append('\n');
        }
    }

    private static void requireText(String value, String name) {
        require(value != null && !value.isBlank(), name + " 不能为空。");
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw invalid(message);
    }

    private static ComposerProblem invalid(String message) {
        return new ComposerProblem(HttpStatus.BAD_REQUEST, "invalid_draft", message, false);
    }

    private static String normalized(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
