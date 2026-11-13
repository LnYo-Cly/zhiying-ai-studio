package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Parts folding drives both message persistence and the v1.1 rendering vocabulary. */
class AgentPartsCollectorTest {

    private static AgentRuntimePort.AgentStreamEvent event(String type, Map<String, Object> payload) {
        return new AgentRuntimePort.AgentStreamEvent(type, payload);
    }

    @Test
    void foldsDeltasToolsAndTasksIntoOrderedParts() {
        AgentPartsCollector collector = new AgentPartsCollector();
        collector.accept(event("reasoning.delta", Map.of("text", "think ")));
        collector.accept(event("reasoning.delta", Map.of("text", "hard")));
        collector.accept(event("assistant.delta", Map.of("text", "hello")));
        collector.accept(event("tool.started", Map.of("toolName", "list_models", "callId", "c1",
                "args", Map.of("modality", "video"))));
        collector.accept(event("tool.finished", Map.of("toolName", "list_models", "callId", "c1",
                "ok", true, "result", Map.of("models", 2))));
        collector.accept(event("task.updated", Map.of("taskId", "t1", "title", "Team task", "status", "running")));
        collector.accept(event("task.updated", Map.of("taskId", "t1", "title", "Team task", "status", "done")));
        collector.accept(event("run.succeeded", Map.of()));

        List<Map<String, Object>> parts = collector.parts();
        assertEquals(4, parts.size());

        assertEquals(Map.of("type", "reasoning", "text", "think hard", "state", "done"), parts.get(0));
        assertEquals(Map.of("type", "text", "text", "hello", "state", "done", "partId", "text_0"), parts.get(1));

        Map<String, Object> tool = parts.get(2);
        assertEquals("tool", tool.get("type"));
        assertEquals("finished", tool.get("state"));
        assertEquals(true, tool.get("ok"));
        assertEquals(Map.of("modality", "video"), tool.get("args"));

        Map<String, Object> task = parts.get(3);
        assertEquals("task", task.get("type"));
        assertEquals("done", task.get("status"));
    }

    /** 契约 §12.1：assistant.delta 是段快照，同 partId 替换、新 partId 开新段。 */
    @Test
    void textDeltasAreSnapshotsReplacedByPartId() {
        AgentPartsCollector collector = new AgentPartsCollector();
        collector.accept(event("assistant.delta", Map.of("text", "a", "partId", "text_0")));
        collector.accept(event("assistant.delta", Map.of("text", "a b", "partId", "text_0")));
        collector.accept(event("assistant.delta", Map.of("text", "工具后的段落", "partId", "text_1")));
        collector.accept(event("reasoning.delta", Map.of("text", "think")));

        List<Map<String, Object>> parts = collector.parts();
        assertEquals(3, parts.size());
        assertEquals("a b", parts.get(0).get("text"));
        assertEquals("工具后的段落", parts.get(1).get("text"));
        assertEquals("think", parts.get(2).get("text"));
    }

    /** Y3-PR2：压缩落成 compaction part（分隔条不是消息），回放时仍在同一位置。 */
    @Test
    void foldsCompactionEventsIntoDividerParts() {
        AgentPartsCollector collector = new AgentPartsCollector();
        collector.accept(event("assistant.delta", Map.of("text", "先说一句", "partId", "text_0")));
        collector.accept(event("memory.compacted", Map.of("summarizedItems", 42, "keptItems", 8,
                "summary", "## 目标\n拍一集")));
        collector.accept(event("memory.compaction_failed", Map.of("reason", "provider_error")));

        List<Map<String, Object>> parts = collector.parts();
        assertEquals(3, parts.size());

        Map<String, Object> compacted = parts.get(1);
        assertEquals("compaction", compacted.get("type"));
        assertEquals("done", compacted.get("state"));
        assertEquals(42, compacted.get("summarizedItems"));
        assertEquals(8, compacted.get("keptItems"));
        assertEquals("## 目标\n拍一集", compacted.get("summary"));

        Map<String, Object> failed = parts.get(2);
        assertEquals("compaction", failed.get("type"));
        assertEquals(true, failed.get("failed"));
        assertEquals("provider_error", failed.get("reason"));
    }
}
