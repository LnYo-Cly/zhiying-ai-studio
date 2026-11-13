package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Folds streamed SSE events into AgentMessagePart segments (contract §10.1) for persistence:
 * text/reasoning deltas append to the last same-type part, tool started/finished upsert by
 * callId, task.updated upserts by taskId.
 */
final class AgentPartsCollector {

    private final List<Map<String, Object>> parts = new ArrayList<>();

    void accept(AgentRuntimePort.AgentStreamEvent event) {
        if (event == null || event.type() == null) return;
        switch (event.type()) {
            // assistant.delta 为段快照（契约 §12.1）：同 partId 替换，非追加。
            case "assistant.delta" -> upsertSnapshot("text", partId(event), text(event));
            case "reasoning.delta" -> appendText("reasoning", text(event));
            case "tool.started" -> upsertTool(event.payload(), true);
            case "tool.finished" -> upsertTool(event.payload(), false);
            case "task.updated" -> upsertTask(event.payload());
            // Y3-PR2：压缩不是一条对话消息，落一个 compaction part，回放时仍是同一条分隔条。
            case "memory.compacted" -> addCompaction(event.payload(), false);
            case "memory.compaction_failed" -> addCompaction(event.payload(), true);
            default -> {
                // run lifecycle events are run-level, not message parts
            }
        }
    }

    List<Map<String, Object>> parts() {
        return parts;
    }

    private static String text(AgentRuntimePort.AgentStreamEvent event) {
        Object text = event.payload() == null ? null : event.payload().get("text");
        return text == null ? null : String.valueOf(text);
    }

    private static String partId(AgentRuntimePort.AgentStreamEvent event) {
        Object partId = event.payload() == null ? null : event.payload().get("partId");
        return partId == null ? "text_0" : String.valueOf(partId);
    }

    /** 段快照替换：同 partId 已存在则覆盖 text，否则按到达顺序新建。 */
    private void upsertSnapshot(String type, String partId, String text) {
        if (text == null || text.isEmpty()) return;
        Map<String, Object> part = findBy(type, "partId", partId);
        if (part == null) {
            part = new LinkedHashMap<>();
            part.put("type", type);
            part.put("partId", partId);
            part.put("state", "done");
            parts.add(part);
        }
        part.put("text", text);
    }

    private void appendText(String type, String text) {
        if (text == null || text.isEmpty()) return;
        if (!parts.isEmpty()) {
            Map<String, Object> last = parts.get(parts.size() - 1);
            if (type.equals(last.get("type"))) {
                last.put("text", String.valueOf(last.get("text")) + text);
                return;
            }
        }
        Map<String, Object> part = new LinkedHashMap<>();
        part.put("type", type);
        part.put("text", text);
        part.put("state", "done");
        parts.add(part);
    }

    private void upsertTool(Map<String, Object> payload, boolean started) {
        if (payload == null) return;
        String callId = String.valueOf(payload.get("callId"));
        Map<String, Object> part = findBy("tool", "callId", callId);
        if (part == null) {
            part = new LinkedHashMap<>();
            part.put("type", "tool");
            part.put("toolName", payload.get("toolName"));
            part.put("callId", payload.get("callId"));
            parts.add(part);
        }
        if (payload.get("args") != null) part.put("args", payload.get("args"));
        if (payload.get("result") != null) part.put("result", payload.get("result"));
        if (payload.get("ok") != null) part.put("ok", payload.get("ok"));
        part.put("state", started ? "running" : "finished");
    }

    private void upsertTask(Map<String, Object> payload) {
        if (payload == null) return;
        String taskId = String.valueOf(payload.get("taskId"));
        Map<String, Object> part = findBy("task", "taskId", taskId);
        if (part == null) {
            part = new LinkedHashMap<>();
            part.put("type", "task");
            part.put("taskId", payload.get("taskId"));
            parts.add(part);
        }
        if (payload.get("title") != null) part.put("title", payload.get("title"));
        if (payload.get("status") != null) part.put("status", payload.get("status"));
        if (payload.get("detail") != null) part.put("detail", payload.get("detail"));
    }

    /** 压缩分隔条：成功带条目数与摘要，失败只带提示原因（裁决 #4 不改动 memory 条目）。 */
    private void addCompaction(Map<String, Object> payload, boolean failed) {
        Map<String, Object> part = new LinkedHashMap<>();
        part.put("type", "compaction");
        part.put("state", "done");
        if (failed) {
            part.put("failed", true);
            part.put("reason", payload == null ? null : payload.get("reason"));
        } else if (payload != null) {
            part.put("summarizedItems", payload.get("summarizedItems"));
            part.put("keptItems", payload.get("keptItems"));
            part.put("summary", payload.get("summary"));
        }
        parts.add(part);
    }

    private Map<String, Object> findBy(String type, String keyField, String value) {
        for (Map<String, Object> part : parts) {
            if (type.equals(part.get("type")) && value.equals(String.valueOf(part.get(keyField)))) {
                return part;
            }
        }
        return null;
    }
}
