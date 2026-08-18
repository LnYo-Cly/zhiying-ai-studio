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
}
