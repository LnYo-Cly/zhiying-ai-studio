package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentEventType;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.AgentToolResult;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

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
    void mapsToolCallAndResultWithArgsAndResultFields() {
        AgentToolCall call = new AgentToolCall("list_models", "{\"modality\":\"video\"}", "c1", "function");
        AgentRuntimePort.AgentStreamEvent started = Ai4jAgentEventBridge.map(event(AgentEventType.TOOL_CALL, "list_models", call));
        assertEquals("tool.started", started.type());
        assertEquals("c1", started.payload().get("callId"));
        assertEquals(Map.of("modality", "video"), started.payload().get("args"));

        AgentToolResult result = new AgentToolResult("list_models", "c1", "{\"count\":2}", null);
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
