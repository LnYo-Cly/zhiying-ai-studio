package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentEventType;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.AgentToolResult;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * ai4j AgentEvent -> studio-agent-api v1.1 SSE vocabulary (contract §10.2):
 * MODEL_REASONING→reasoning.delta, MODEL_RESPONSE→assistant.delta, TOOL_CALL/RESULT→
 * tool.started/finished, TEAM_TASK_*→task.updated, ERROR→run.failed.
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
            case MODEL_RESPONSE -> event.getMessage() == null ? null : text("assistant.delta", event.getMessage());
            case TOOL_CALL -> toolStarted(event);
            case TOOL_RESULT -> toolFinished(event);
            case TEAM_TASK_CREATED -> taskUpdated(event, "created");
            case TEAM_TASK_UPDATED -> taskUpdated(event, null);
            case ERROR -> new AgentRuntimePort.AgentStreamEvent("run.failed",
                    Map.of("code", "AGENT_ERROR", "message", String.valueOf(event.getMessage())));
            default -> null;
        };
    }

    private static AgentRuntimePort.AgentStreamEvent text(String type, String message) {
        if (message == null || message.isEmpty()) return null;
        return new AgentRuntimePort.AgentStreamEvent(type, Map.of("text", message));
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
        payload.put("ok", result.getOutput() != null);
        payload.put("result", parseJson(result.getOutput()));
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
            return JSON.readValue(raw, MAP);
        } catch (Exception exception) {
            // Tool args/results are model-generated JSON strings; non-JSON output is kept verbatim.
            return Map.of("text", raw);
        }
    }
}
