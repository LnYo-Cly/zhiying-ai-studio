package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentRunResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentSessionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class StudioAgentPayloadMapper {

    private static final Pattern JAVA_BLOCK_TEXT =
            Pattern.compile("^\\[?\\{.*?\\btext=(.*)\\}\\]?$", Pattern.DOTALL);

    private final ObjectMapper objectMapper;

    StudioAgentPayloadMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    AgentSessionResponseDTO toSession(AgentSessionEntity entity) {
        return new AgentSessionResponseDTO(entity.getId(), entity.getWorkspaceId(), entity.getProjectId(),
                entity.getTitle(), entity.getStatus(), entity.getProviderId(), entity.getModelId(),
                entity.getProtocol(), entity.getCreatedAt(), entity.getUpdatedAt(), entity.getLastMessageAt());
    }

    AgentMessageResponseDTO toMessage(AgentMessageEntity entity) {
        return new AgentMessageResponseDTO(entity.getId(), entity.getSessionId(), entity.getRole(),
                readJson(entity.getContentJson()), readParts(entity.getPartsJson()),
                entity.getTokenInput(), entity.getTokenOutput(), entity.getCreatedAt());
    }

    private List<Map<String, Object>> readParts(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<List<Map<String, Object>>>() { });
        } catch (Exception exception) {
            return List.of();
        }
    }

    AgentRunResponseDTO toRun(AgentRunEntity entity) {
        return new AgentRunResponseDTO(entity.getId(), entity.getSessionId(), entity.getStatus(),
                entity.getTriggerKind(), entity.getErrorCode(), entity.getErrorMessage(),
                entity.getStartedAt(), entity.getFinishedAt());
    }

    Map<String, Object> toAskUser(AgentAskUserEntity entity) {
        Map<String, Object> out = new HashMap<>();
        out.put("id", entity.getId());
        out.put("runId", entity.getRunId());
        out.put("sessionId", entity.getSessionId());
        out.put("status", entity.getStatus());
        out.put("request", readJson(entity.getRequestJson()));
        out.put("createdAt", entity.getCreatedAt() == null ? null : entity.getCreatedAt().toString());
        return out;
    }

    ModelCatalogItemResponseDTO toModel(Map<String, Object> row) {
        Integer contextWindow = row.get("contextWindowTokens") instanceof Number number
                ? number.intValue() : null;
        return new ModelCatalogItemResponseDTO(
                String.valueOf(row.get("id")), String.valueOf(row.get("modality")),
                String.valueOf(row.get("providerId")), String.valueOf(row.get("protocol")),
                String.valueOf(row.get("displayName")), contextWindow,
                asBool(row.get("supportsVision")), asBool(row.get("supportsTools")),
                asBool(row.get("enabled")), row.get("metadataJson") instanceof String metadata
                        ? readJson(metadata) : Map.of());
    }

    String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception exception) {
            throw new IllegalStateException("json write failed", exception);
        }
    }

    Map<String, Object> readJson(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<>() { });
        } catch (Exception exception) {
            return Map.of("raw", raw);
        }
    }

    String normalizeAssistantText(String raw) {
        String text = raw == null ? "" : raw.trim();
        for (int depth = 0; depth < 4; depth++) {
            String unwrapped = unwrapContentBlocks(text);
            if (unwrapped.equals(text)) break;
            text = unwrapped;
        }
        return text;
    }

    private String unwrapContentBlocks(String text) {
        if (text.isEmpty() || (text.charAt(0) != '[' && text.charAt(0) != '{')) return text;
        try {
            String joined = joinBlockText(objectMapper.readTree(text));
            if (joined != null && !joined.isBlank()) return joined.trim();
        } catch (Exception ignored) {
            // Not JSON; try the Java List#toString representation below.
        }
        Matcher matcher = JAVA_BLOCK_TEXT.matcher(text);
        return matcher.matches() ? matcher.group(1).trim() : text;
    }

    private static String joinBlockText(com.fasterxml.jackson.databind.JsonNode node) {
        if (node.isObject()) return node.path("text").isTextual() ? node.get("text").asText() : null;
        if (!node.isArray()) return null;
        StringBuilder out = new StringBuilder();
        for (com.fasterxml.jackson.databind.JsonNode element : node) {
            String part = joinBlockText(element);
            if (part == null) return null;
            out.append(part);
        }
        return out.toString();
    }

    boolean asBool(Object value) {
        if (value instanceof Boolean bool) return bool;
        return value != null && Boolean.parseBoolean(String.valueOf(value));
    }

    String safeMessage(Exception exception) {
        String message = exception.getMessage();
        if (message == null || message.isBlank()) return exception.getClass().getSimpleName();
        return message.length() > 300 ? message.substring(0, 300) : message;
    }

    String id(String prefix) {
        return prefix + "_" + UUID.randomUUID().toString().replace("-", "");
    }

    String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
