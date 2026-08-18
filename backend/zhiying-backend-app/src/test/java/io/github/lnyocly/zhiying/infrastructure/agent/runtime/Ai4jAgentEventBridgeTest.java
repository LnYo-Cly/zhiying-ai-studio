package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentEventType;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.AgentToolResult;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** The bridge mapping is the contract §10.2 table; type or field drift breaks the FE state machine. */
class Ai4jAgentEventBridgeTest {

    private static AgentEvent event(AgentEventType type, String message, Object payload) {
        return AgentEvent.builder()
                .eventId("evt_1")
                .type(type)
                .step(1)
                .message(message)
                .payload(payload)
                .build();
    }

    @Test
    void mapsModelReasoningAndResponse() {
        assertEquals("reasoning.delta",
                Ai4jAgentEventBridge.map(event(AgentEventType.MODEL_REASONING, "thinking", null)).type());
        assertEquals(Map.of("text", "answer"),
                Ai4jAgentEventBridge.map(event(AgentEventType.MODEL_RESPONSE, "answer", null)).payload());
        // raw-response pass (message == null) must not produce a delta
        assertNull(Ai4jAgentEventBridge.map(event(AgentEventType.MODEL_RESPONSE, null, new Object())));
    }

    @Test
    void modelResponsePassesThroughRawTextForSnapshotSanitizing() {
        // 契约 §12.2：桥层对 MODEL_RESPONSE 原文透传，净化由 case 层快照累积统一处理。
        String raw = "{type=input_text,text=[{\"type\":\"input_text\",\"text\":\"需要确认关键信息。\"}]} [blocked]";
        AgentRuntimePort.AgentStreamEvent delta = Ai4jAgentEventBridge.map(event(AgentEventType.MODEL_RESPONSE, raw, null));
        assertEquals("assistant.delta", delta.type());
        assertEquals(raw, delta.payload().get("text"));
    }

    @Test
    void mapsToolCallAndResultWithArgsAndResultFields() {
        AgentToolCall call = new AgentToolCall("list_models", "{\"modality\":\"video\"}", "c1", "function");
        AgentRuntimePort.AgentStreamEvent started = Ai4jAgentEventBridge.map(event(AgentEventType.TOOL_CALL, "list_models", call));
        assertEquals("tool.started", started.type());
        assertEquals("c1", started.payload().get("callId"));
        assertEquals(Map.of("modality", "video"), started.payload().get("args"));

        AgentToolResult result = AgentToolResult.builder()
                .name("list_models").callId("c1").output("{\"count\":2}").build();
        AgentRuntimePort.AgentStreamEvent finished =
                Ai4jAgentEventBridge.map(event(AgentEventType.TOOL_RESULT, "{\"count\":2}", result));
        assertEquals("tool.finished", finished.type());
        assertEquals(true, finished.payload().get("ok"));
        assertEquals(Map.of("count", 2), finished.payload().get("result"));
    }

    @Test
    void mapsTeamTaskEventsToCreatedAndDone() {
        Map<String, Object> created = Map.of("taskId", "t1", "title", "Team task", "task", "plan shots");
        AgentRuntimePort.AgentStreamEvent createdEvent =
                Ai4jAgentEventBridge.map(event(AgentEventType.TEAM_TASK_CREATED, "team.task:t1 planned", created));
        assertEquals("task.updated", createdEvent.type());
        assertEquals("created", createdEvent.payload().get("status"));

        Map<String, Object> done = Map.of("taskId", "t1", "title", "Team task", "status", "completed");
        assertEquals("done", Ai4jAgentEventBridge.map(event(AgentEventType.TEAM_TASK_UPDATED, "done", done))
                .payload().get("status"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void unwrapsContentBlockEnvelopesInToolArgsAndResults() {
        // 整个 args 就是信封数组（图 2 泄漏形态）
        AgentToolCall envelope = new AgentToolCall("ask_user",
                "[{\"type\":\"input_text\",\"text\":\"横屏还是竖屏？\"}]", "c2", "function");
        assertEquals(Map.of("text", "横屏还是竖屏？"),
                Ai4jAgentEventBridge.map(event(AgentEventType.TOOL_CALL, "ask_user", envelope)).payload().get("args"));

        // args 对象里的字符串字段是嵌套信封字符串
        AgentToolCall nested = new AgentToolCall("ask_user",
                "{\"question\":\"[{\\\"type\\\":\\\"input_text\\\",\\\"text\\\":\\\"要 9:16 吗？\\\"}]\"}", "c3", "function");
        Map<String, Object> nestedArgs = (Map<String, Object>) Ai4jAgentEventBridge
                .map(event(AgentEventType.TOOL_CALL, "ask_user", nested)).payload().get("args");
        assertEquals("要 9:16 吗？", nestedArgs.get("question"));

        // 普通数组/普通 JSON 字符串参数不被误伤
        AgentToolCall plain = new AgentToolCall("workspace_propose_ops",
                "{\"tags\":[\"a\",\"b\"],\"patch\":\"{\\\"a\\\":1}\"}", "c4", "function");
        Map<String, Object> plainArgs = (Map<String, Object>) Ai4jAgentEventBridge
                .map(event(AgentEventType.TOOL_CALL, "workspace_propose_ops", plain)).payload().get("args");
        assertEquals(List.of("a", "b"), plainArgs.get("tags"));
        assertEquals("{\"a\":1}", plainArgs.get("patch"));

        // result 侧同样净化
        AgentToolResult result = AgentToolResult.builder()
                .name("ask_user").callId("c2")
                .output("[{\"type\":\"input_text\",\"text\":\"好的\"}]").build();
        assertEquals(Map.of("text", "好的"), Ai4jAgentEventBridge
                .map(event(AgentEventType.TOOL_RESULT, "ask_user", result)).payload().get("result"));
    }

    @Test
    void mapsErrorToRunFailedAndSkipsUnmappedTypes() {
        AgentRuntimePort.AgentStreamEvent failed =
                Ai4jAgentEventBridge.map(event(AgentEventType.ERROR, "boom", null));
        assertEquals("run.failed", failed.type());
        assertEquals("AGENT_ERROR", failed.payload().get("code"));
        assertEquals("boom", failed.payload().get("message"));
        assertNull(Ai4jAgentEventBridge.map(event(AgentEventType.STEP_START, "s", null)));
        assertNull(Ai4jAgentEventBridge.map(event(AgentEventType.FINAL_OUTPUT, "final", null)));
    }
}
