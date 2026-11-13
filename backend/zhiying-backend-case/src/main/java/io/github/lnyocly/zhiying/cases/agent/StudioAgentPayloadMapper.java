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

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class StudioAgentPayloadMapper {

    private static final Pattern JAVA_BLOCK_TEXT =
            Pattern.compile("^\\[?\\{.*?\\btext=(.*)\\}\\]?$", Pattern.DOTALL);
    /** 尾部内容标记（如 " [blocked]"）。 */
    private static final Pattern TRAILING_MARKER = Pattern.compile("\\s*\\[[a-z_]+\\]\\s*$");
    /** 截断信封兜底：首个 text 头（"text":" 或 text=）。 */
    private static final Pattern TEXT_HEAD = Pattern.compile("\"text\"\\s*:\\s*\"|\\btext\\s*=");
    /** 截断信封兜底：正文尾部的信封残骸。 */
    private static final Pattern TRAILING_SKINS = Pattern.compile("[\\s\"'\\}\\]]+$");

    private final ObjectMapper objectMapper;

    StudioAgentPayloadMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    AgentSessionResponseDTO toSession(AgentSessionEntity entity) {
        Map<String, Object> metadata = readJson(entity.getMetadataJson());
        List<String> skillIds = List.of();
        Object rawSkills = metadata.get("selectedSkillIds");
        if (rawSkills instanceof List<?> values) {
            skillIds = values.stream()
                    .map(value -> value == null ? null : String.valueOf(value).trim())
                    .filter(text -> text != null && !text.isBlank() && !"null".equals(text))
                    .distinct()
                    .toList();
        }
        return new AgentSessionResponseDTO(entity.getId(), entity.getWorkspaceId(), entity.getProjectId(),
                entity.getTitle(), entity.getStatus(), entity.getProviderId(), entity.getModelId(),
                entity.getProtocol(), entity.getCreatedAt(), entity.getUpdatedAt(), entity.getLastMessageAt(),
                skillIds, StudioAgentPermission.read(this, entity).wireValue());
    }

    AgentMessageResponseDTO toMessage(AgentMessageEntity entity) {
        return toMessage(entity, null);
    }

    AgentMessageResponseDTO toMessage(AgentMessageEntity entity, Long creditsCharged) {
        Map<String, Object> content = readJson(entity.getContentJson());
        List<Map<String, Object>> parts = readParts(entity.getPartsJson());
        if ("assistant".equals(entity.getRole())) {
            // 契约 §12.2 出口净化：净化器上线前入库的存量消息可能仍带内容块信封，读出口统一剥壳。
            content = sanitizeAssistantText(content);
            parts = sanitizeAssistantParts(parts);
        }
        return new AgentMessageResponseDTO(entity.getId(), entity.getSessionId(), entity.getRole(),
                content, parts,
                entity.getTokenInput(), entity.getTokenOutput(),
                entity.getCacheReadTokens(), entity.getCacheCreationTokens(), entity.getReasoningTokens(),
                creditsCharged, entity.getCreatedAt());
    }

    private Map<String, Object> sanitizeAssistantText(Map<String, Object> content) {
        Object text = content.get("text");
        if (text instanceof String raw && !raw.isBlank()) {
            String clean = normalizeAssistantText(raw);
            if (!clean.equals(raw)) {
                Map<String, Object> copy = new HashMap<>(content);
                copy.put("text", clean);
                return copy;
            }
        }
        return content;
    }

    private List<Map<String, Object>> sanitizeAssistantParts(List<Map<String, Object>> parts) {
        boolean changed = false;
        List<Map<String, Object>> out = new ArrayList<>(parts.size());
        for (Map<String, Object> part : parts) {
            if (("text".equals(part.get("type")) || "reasoning".equals(part.get("type")))
                    && part.get("text") instanceof String raw) {
                String clean = normalizeAssistantText(raw);
                if (!clean.equals(raw)) {
                    Map<String, Object> copy = new HashMap<>(part);
                    copy.put("text", clean);
                    part = copy;
                    changed = true;
                }
            }
            out.add(part);
        }
        return changed ? out : parts;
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
        // credentialReady：markByok 对常驻条目写入的瞬时行字段，只透传到 DTO。
        Boolean credentialReady = row.get("credentialReady") instanceof Boolean ready ? ready : null;
        Map<String, Object> metadata = row.get("metadataJson") instanceof String text
                ? readJson(text) : Map.of();
        // BYOK 常驻条目不消耗平台积分：creditCost/每百万定价不下发，避免把平台价标成用户的费用。
        boolean byokResident = credentialReady != null;
        return new ModelCatalogItemResponseDTO(
                String.valueOf(row.get("id")), String.valueOf(row.get("modality")),
                String.valueOf(row.get("providerId")), String.valueOf(row.get("protocol")),
                String.valueOf(row.get("displayName")), contextWindow,
                asBool(row.get("supportsVision")), asBool(row.get("supportsTools")),
                asBool(row.get("enabled")), metadata,
                byokResident ? null : intOrNull(row.get("creditCost")),
                stringOrNull(row.get("minModelTier")),
                null, credentialReady,
                intOrNull(row.get("channelCount")),
                stringOrNull(row.get("providerDisplayName")),
                stringOrNull(metadata.get("providerBrandId")),
                byokResident ? null : tokenPricing(metadata),
                opsTags(metadata));
    }

    /** metadata.pricing.{inputPerMillion,outputPerMillion,currency} → {input,output,unit}；两价皆缺时不下发。 */
    private ModelCatalogItemResponseDTO.TokenPricing tokenPricing(Map<String, Object> metadata) {
        if (!(metadata.get("pricing") instanceof Map<?, ?> pricing)) return null;
        Double input = doubleOrNull(pricing.get("inputPerMillion"));
        Double output = doubleOrNull(pricing.get("outputPerMillion"));
        if (input == null && output == null) return null;
        return new ModelCatalogItemResponseDTO.TokenPricing(
                input, output, stringOrNull(pricing.get("currency")));
    }

    /** metadata.opsTags [{kind?,label,value?}]：无 label 的项丢弃（没有可展示文案），整体空则不下发。 */
    private List<ModelCatalogItemResponseDTO.OpsTag> opsTags(Map<String, Object> metadata) {
        if (!(metadata.get("opsTags") instanceof List<?> tags)) return null;
        List<ModelCatalogItemResponseDTO.OpsTag> out = new ArrayList<>(tags.size());
        for (Object tag : tags) {
            if (!(tag instanceof Map<?, ?> item)) continue;
            String label = stringOrNull(item.get("label"));
            if (label == null) continue;
            out.add(new ModelCatalogItemResponseDTO.OpsTag(
                    stringOrNull(item.get("kind")), label, stringOrNull(item.get("value"))));
        }
        return out.isEmpty() ? null : out;
    }

    private static Integer intOrNull(Object value) {
        return value instanceof Number number ? number.intValue() : null;
    }

    private static Double doubleOrNull(Object value) {
        return value instanceof Number number ? number.doubleValue() : null;
    }

    private static String stringOrNull(Object value) {
        return value instanceof String text && !text.isBlank() ? text : null;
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

    /**
     * 助手文本统一净化（契约 §12.2 唯一权威点）：上游/ai4j 会把正文打成损坏的
     * 内容块信封（合法 JSON / Java toString / 引号转义 / 多层嵌套 / 截断 / 尾部 [blocked] 标记）。
     * 循环剥壳 ≤6 层，非块形态原样返回。
     */
    String normalizeAssistantText(String raw) {
        String text = raw == null ? "" : raw.trim();
        for (int depth = 0; depth < 6; depth++) {
            String peeled = peelEnvelopeOnce(text);
            if (peeled == null || peeled.equals(text)) break;
            text = peeled.trim();
        }
        return text;
    }

    /** @return 剥一层壳的结果；null = 本层剥不动（原文即正文）。 */
    private String peelEnvelopeOnce(String text) {
        if (text.isEmpty() || (text.charAt(0) != '[' && text.charAt(0) != '{')) return null;
        String stripped = TRAILING_MARKER.matcher(text).replaceFirst("").trim();
        if (stripped.isEmpty()) return null;
        // 1) 合法 JSON（严格，失败退流式首值容忍尾部垃圾）→ 拼接 text 字段
        String viaJson = extractJsonText(stripped);
        if (viaJson != null) return viaJson;
        // 2) Java toString 块（{type=input_text,text=<…>}）
        Matcher javaBlock = JAVA_BLOCK_TEXT.matcher(stripped);
        if (javaBlock.matches()) return javaBlock.group(1).trim();
        // 3) 引号转义形态（provider 双重编码）：还原引号后重试 1+2
        if (stripped.contains("\\\"")) {
            String unescaped = stripped.replace("\\\"", "\"");
            viaJson = extractJsonText(unescaped);
            if (viaJson != null) return viaJson;
            javaBlock = JAVA_BLOCK_TEXT.matcher(unescaped);
            if (javaBlock.matches()) return javaBlock.group(1).trim();
        }
        // 4) 截断信封兜底：仍残留 input_text 标记 → 取首个 text 头之后的正文、剥尾部残骸
        if (text.contains("input_text")) {
            for (String candidate : new String[]{stripped, stripped.replace("\\\"", "\"")}) {
                Matcher head = TEXT_HEAD.matcher(candidate);
                if (head.find()) {
                    String body = TRAILING_SKINS.matcher(candidate.substring(head.end())).replaceFirst("");
                    if (!body.isBlank()) return decodeEscapes(body);
                }
            }
        }
        return null;
    }

    /** JSON → 依序拼接 text 字段值；严格解析失败退流式首值（容忍尾部垃圾）；提不出返回 null。 */
    private String extractJsonText(String candidate) {
        try {
            String joined = joinBlockText(objectMapper.readTree(candidate));
            if (joined != null && !joined.isBlank()) return joined;
        } catch (Exception ignored) {
            // 尾部垃圾导致整串非法 JSON，下面只读首值。
        }
        try (com.fasterxml.jackson.core.JsonParser parser = objectMapper.getFactory().createParser(candidate)) {
            parser.nextToken();
            String joined = joinBlockText(objectMapper.readTree(parser));
            if (joined != null && !joined.isBlank()) return joined;
        } catch (Exception ignored) {
            // 连首值都不完整，交给下一策略。
        }
        return null;
    }

    /** 兜底路径的常见转义解码（salvage 取的是原始切片，未经 JSON 解码）。 */
    private static String decodeEscapes(String value) {
        String placeholder = String.valueOf((char) 0xE000); // 私用区占位符，正文不出现
        return value.replace("\\\\", placeholder)
                .replace("\\n", "\n")
                .replace("\\t", "\t")
                .replace("\\\"", "\"")
                .replace(placeholder, "\\");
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
        // 包装异常（如 IllegalStateException("agent runtime failed")）本身没信息，
        // 取 cause 链最深处异常类名+消息作为诊断摘要。
        Throwable deepest = exception;
        while (deepest.getCause() != null && deepest.getCause() != deepest) {
            deepest = deepest.getCause();
        }
        String message = deepest.getMessage();
        String summary = (message == null || message.isBlank())
                ? deepest.getClass().getSimpleName()
                : deepest.getClass().getSimpleName() + ": " + message;
        return summary.length() > 300 ? summary.substring(0, 300) : summary;
    }

    String id(String prefix) {
        return prefix + "_" + UUID.randomUUID().toString().replace("-", "");
    }

    String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
