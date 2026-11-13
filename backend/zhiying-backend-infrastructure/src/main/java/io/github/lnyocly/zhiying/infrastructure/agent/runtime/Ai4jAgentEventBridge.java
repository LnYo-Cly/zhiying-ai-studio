package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.compact.CompactResult;
import io.github.lnyocly.ai4j.agent.context.ContextReport;
import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentEventType;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.AgentToolResult;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ai4j AgentEvent -> studio-agent-api v1.1 SSE vocabulary (contract §10.2):
 * MODEL_REASONING→reasoning.delta, MODEL_RESPONSE→assistant.delta, TOOL_CALL/RESULT→
 * tool.started/finished, MEMORY_COMPRESS→memory.compacted|memory.compaction_failed,
 * TEAM_TASK_*→task.updated, ERROR→run.failed.
 *
 * FINAL_OUTPUT is NOT forwarded: the case layer emits the terminal `assistant.message`
 * (with messageId) after persisting, which is the observable protocol event.
 * ai4j publishes MODEL_RESPONSE twice (text, then raw response); only the text pass
 * carries a message, the raw pass is skipped by the message==null guard.
 */
final class Ai4jAgentEventBridge {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };

    private Ai4jAgentEventBridge() {
    }

    static AgentRuntimePort.AgentStreamEvent map(AgentEvent event) {
        if (event == null || event.getType() == null) return null;
        return switch (event.getType()) {
            case MODEL_REASONING -> text("reasoning.delta", event.getMessage());
            case MODEL_RESPONSE -> {
                // 契约 §12.2：文本净化唯一权威点在 case 层（TurnRunner 快照累积），
                // 桥层原文透传——逐事件净化对跨事件信封必然失效。
                yield text("assistant.delta", event.getMessage());
            }
            case TOOL_CALL -> toolStarted(event);
            case TOOL_RESULT -> toolFinished(event);
            case MEMORY_COMPRESS -> memoryCompressed(event);
            case TEAM_TASK_CREATED -> taskUpdated(event, "created");
            case TEAM_TASK_UPDATED -> taskUpdated(event, null);
            case ERROR -> new AgentRuntimePort.AgentStreamEvent("run.failed",
                    Map.of("code", "AGENT_ERROR", "message", String.valueOf(event.getMessage())));
            default -> null;
        };
    }

    /**
     * Y3-PR2 §3.4: {@code MEMORY_COMPRESS} 携带 {@link CompactResult}（payload）。
     *
     * <p>成功（summary 非空）→ {@code memory.compacted}，带条目数与摘要正文，前端渲染分隔条。
     * 失败（策略按裁决 #4 保留原 memory、只置空 summary）→ {@code memory.compaction_failed}，
     * 前端只给一条轻提示。ai4j 在 compact 返回 null 时也会 publish，这里一并按失败处理。
     */
    private static AgentRuntimePort.AgentStreamEvent memoryCompressed(AgentEvent event) {
        // 同一事件类型也承载「上下文投影报告」（BaseAgentRuntime.java:687，ContextProjector 路径）：
        // 那不是压缩，也没有丢条目，不能报成 compaction_failed。
        if (event.getPayload() instanceof ContextReport) {
            return null;
        }
        if (!(event.getPayload() instanceof CompactResult result)) {
            return new AgentRuntimePort.AgentStreamEvent("memory.compaction_failed",
                    Map.of("reason", "no_result"));
        }
        String summary = result.getSummary() == null ? "" : result.getSummary().trim();
        if (summary.isEmpty()) {
            List<String> notes = result.getContextReport() == null
                    ? List.of() : result.getContextReport().getNotes();
            return new AgentRuntimePort.AgentStreamEvent("memory.compaction_failed",
                    Map.of("reason", notes.isEmpty() ? "unknown" : notes.get(0)));
        }
        ContextReport report = result.getContextReport();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("summarizedItems", report == null ? 0 : report.getDroppedItemCount());
        payload.put("keptItems", report == null ? 0 : report.getProjectedItemCount());
        payload.put("summary", summary);
        return new AgentRuntimePort.AgentStreamEvent("memory.compacted", payload);
    }

    private static AgentRuntimePort.AgentStreamEvent text(String type, String message) {
        if (message == null || message.isEmpty()) return null;
        return new AgentRuntimePort.AgentStreamEvent(type, Map.of("text", message));
    }

    @SuppressWarnings("unchecked")
    private static void collectText(Object node, StringBuilder sb) {
        if (node instanceof String value) {
            String trimmed = value.trim();
            if (trimmed.isEmpty()) return;
            if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
                try {
                    collectText(JSON.readValue(trimmed, Object.class), sb); // 双层嵌套的块字符串
                    return;
                } catch (Exception plain) { /* 普通文本恰以括号开头，按文本处理 */ }
            }
            if (!sb.isEmpty()) sb.append("\n");
            sb.append(value);
        } else if (node instanceof List<?> list) {
            for (Object item : list) collectText(item, sb);
        } else if (node instanceof Map<?, ?> map) {
            Object text = map.get("text");
            if (text instanceof String) collectText(text, sb);
        }
    }

    private static AgentRuntimePort.AgentStreamEvent toolStarted(AgentEvent event) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("toolName", event.getMessage());
        if (event.getPayload() instanceof AgentToolCall call) {
            payload.put("callId", call.getCallId());
            payload.put("args", parseJson(call.getArguments()));
        }
        return new AgentRuntimePort.AgentStreamEvent("tool.started", payload);
    }

    private static AgentRuntimePort.AgentStreamEvent toolFinished(AgentEvent event) {
        if (!(event.getPayload() instanceof AgentToolResult result)) {
            return event.getMessage() == null ? null : new AgentRuntimePort.AgentStreamEvent("tool.finished",
                    Map.of("toolName", event.getMessage(), "ok", true));
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("toolName", result.getName() == null ? event.getMessage() : result.getName());
        payload.put("callId", result.getCallId());
        payload.put("ok", !result.isFailed());
        payload.put("result", parseJson(result.getOutput()));
        if (result.isFailed() && result.getError() != null) {
            payload.put("error", result.getError());
        }
        return new AgentRuntimePort.AgentStreamEvent("tool.finished", payload);
    }

    @SuppressWarnings("unchecked")
    private static AgentRuntimePort.AgentStreamEvent taskUpdated(AgentEvent event, String createdStatus) {
        if (!(event.getPayload() instanceof Map<?, ?> raw) || raw.isEmpty()) return null;
        Map<String, Object> source = (Map<String, Object>) raw;
        Map<String, Object> payload = new LinkedHashMap<>();
        Object taskId = source.get("taskId");
        if (taskId == null) return null;
        payload.put("taskId", String.valueOf(taskId));
        payload.put("title", source.get("title") == null ? String.valueOf(source.get("task")) : String.valueOf(source.get("title")));
        payload.put("status", createdStatus != null ? createdStatus : normalizeStatus(source.get("status")));
        if (source.get("detail") != null) payload.put("detail", source.get("detail"));
        return new AgentRuntimePort.AgentStreamEvent("task.updated", payload);
    }

    /** ai4j task phases -> contract §10.2 status vocabulary created|running|done|failed. */
    private static String normalizeStatus(Object status) {
        String value = status == null ? "" : String.valueOf(status);
        return switch (value) {
            case "planned", "pending", "ready" -> "created";
            case "completed" -> "done";
            case "failed", "blocked" -> "failed";
            default -> "running";
        };
    }

    private static Object parseJson(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return sanitizeEnvelopes(JSON.readValue(raw, MAP));
        } catch (Exception exception) {
            // Tool args/results are model-generated JSON strings; non-object output (plain text or a
            // content-block envelope array) is wrapped as {"text": …} with envelopes collapsed.
            String unwrapped = unwrapEnvelope(raw);
            return unwrapped == null ? null : Map.of("text", unwrapped);
        }
    }

    /**
     * 深度遍历工具 args/result，把字符串叶子上的内容块信封
     * [{"type":"input_text","text":…}] 替换为提取出的文本；其余值原样保留。
     * 与 MODEL_RESPONSE 的 extractText 同一族缺陷（MiniMax 工具回合），统一在桥层净化。
     */
    private static Object sanitizeEnvelopes(Object value) {
        if (value instanceof String text) {
            String unwrapped = unwrapEnvelope(text);
            return unwrapped == null ? text : unwrapped;
        }
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> out = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) out.put(String.valueOf(entry.getKey()), sanitizeEnvelopes(entry.getValue()));
            return out;
        }
        if (value instanceof List<?> list) {
            return list.stream().map(Ai4jAgentEventBridge::sanitizeEnvelopes).toList();
        }
        return value;
    }

    /** 内容块信封（可嵌套）→ 依序拼接 text 值；非该形态原样返回；信封提取不到文本返回 null。 */
    private static String unwrapEnvelope(String raw) {
        if (raw == null || raw.isBlank()) return raw;
        Object parsed;
        try {
            parsed = JSON.readValue(raw, Object.class);
        } catch (Exception trailingJunk) {
            try (com.fasterxml.jackson.core.JsonParser parser = JSON.getFactory().createParser(raw)) {
                parser.nextToken();
                parsed = JSON.readValue(parser, Object.class);
            } catch (Exception notJson) {
                return raw;
            }
        }
        if (!isTextEnvelope(parsed)) return raw;
        StringBuilder sb = new StringBuilder();
        collectText(parsed, sb);
        return sb.isEmpty() ? null : sb.toString();
    }

    /** 信封判定：非空数组，且每个元素都是含 "text" 的对象（或同类数组的嵌套）。 */
    private static boolean isTextEnvelope(Object node) {
        if (node instanceof List<?> list) return !list.isEmpty() && list.stream().allMatch(Ai4jAgentEventBridge::isTextEnvelope);
        return node instanceof Map<?, ?> map && map.get("text") != null;
    }
}
