package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostAskUserToolExecutor;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HostAskUserToolTest {

    @Test
    void askUserToolPausesHostLikeAskUserQuestion() {
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_1")
                .arguments("{\"question\":\"Use 9:16?\",\"choices\":[\"Yes\",\"No\"],\"reason\":\"aspect ratio\"}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        assertEquals("Use 9:16?", ex.getQuestion());
        assertEquals("call_1", ex.getCallId());
        assertTrue(ex.getChoices().contains("Yes"));
        assertEquals("ai4j.ask_user.request", ex.getRequestEnvelope().get("type"));
    }

    @Test
    void askUserToolBatchesQuestionsAndKeepsLegacySnapshot() {
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_2")
                .arguments("{\"questions\":[{\"question\":\"Q1\",\"choices\":[\"A\",\"B\"],\"multiple\":true,\"defaultChoice\":\"A\"},{\"question\":\"Q2\"},"
                        + "{\"question\":\"  \"},{\"question\":\"Q3\"},{\"question\":\"Q4\"},{\"question\":\"Q5\"}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        // 6 题里 1 题空白 → 5 题有效 → 裁到 4 题
        List<?> questions = (List<?>) ex.getRequestEnvelope().get("questions");
        assertEquals(4, questions.size());
        assertEquals("Q1", ex.getQuestion());
        @SuppressWarnings("unchecked")
        Map<String, Object> first = (Map<String, Object>) questions.get(0);
        assertTrue(((List<?>) first.get("choices")).contains("A"));
        assertEquals(Boolean.TRUE, first.get("multiple"));
        assertEquals("A", first.get("defaultChoice"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void askUserToolUnwrapsSchemaShapedChoices() {
        // MiniMax 实测：choices 偶发写成 schema 形态 {"item": [...]}，需解包成选项数组。
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_3")
                .arguments("{\"questions\":[{\"question\":\"画幅？\",\"choices\":{\"item\":[\"9:16\",\"16:9\"]},\"defaultChoice\":\"9:16\"}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        Map<String, Object> first = (Map<String, Object>) ((List<?>) ex.getRequestEnvelope().get("questions")).get(0);
        assertTrue(((List<?>) first.get("choices")).contains("16:9"));
    }
}
