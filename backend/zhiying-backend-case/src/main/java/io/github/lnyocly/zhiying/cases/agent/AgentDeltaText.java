package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * assistant.delta 文本净化（case 层兜底）。
 *
 * 背景：ai4j MODEL_RESPONSE 的 message 在 MiniMax（anthropic_messages 兼容端点）下可能是
 * 内容块 JSON（实测形态 `[{"type":"input_text","text":...}]`，可多层嵌套），且尾部可能带
 * 内容标记（如 " [blocked]"）导致整串非法 JSON。infrastructure 桥里有同款提取；这里在
 * 事件发布前再做一层同样的净化，保证任何一层缺位时前端都不会看到块 JSON 泄漏。
 */
final class AgentDeltaText {

    private static final ObjectMapper JSON = new ObjectMapper();

    private AgentDeltaText() {
    }

    /** 块 JSON → 依序拼接 "text" 值（嵌套递归）；非 JSON 原样返回；提取不到返回 null。 */
    static String extract(String message) {
        if (message == null || message.isBlank()) return null;
        JsonNode root = readFirstJsonValue(message);
        if (root == null) return message.trim().isEmpty() ? null : message;
        StringBuilder sb = new StringBuilder();
        collect(root, sb);
        return sb.isEmpty() ? null : sb.toString();
    }

    /** 只读第一个完整 JSON 值，容忍尾部垃圾（如 " [blocked]"）。 */
    private static JsonNode readFirstJsonValue(String message) {
        try {
            return JSON.readTree(message);
        } catch (Exception trailingJunk) {
            try (var parser = JSON.getFactory().createParser(message)) {
                parser.nextToken();
                return JSON.readTree(parser);
            } catch (Exception notJson) {
                return null;
            }
        }
    }

    private static void collect(JsonNode node, StringBuilder sb) {
        if (node == null) return;
        if (node.isTextual()) {
            String value = node.asText();
            String trimmed = value.trim();
            if (trimmed.isEmpty()) return;
            if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
                JsonNode nested = readFirstJsonValue(trimmed);
                if (nested != null) {
                    collect(nested, sb);
                    return;
                }
            }
            if (!sb.isEmpty()) sb.append('\n');
            sb.append(value);
        } else if (node.isArray()) {
            node.forEach(item -> collect(item, sb));
        } else if (node.isObject() && node.has("text") && node.get("text").isTextual()) {
            collect(node.get("text"), sb);
        }
    }
}
