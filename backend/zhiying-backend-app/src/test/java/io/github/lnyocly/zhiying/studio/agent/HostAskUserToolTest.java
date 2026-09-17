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

    @Test
    @SuppressWarnings("unchecked")
    void askUserToolUnwrapsValueWrappedChoices() {
        // 实测形状：choices:[{"value":"文本"}]，此前 String.valueOf(map) 落成 {value=...} 裸串。
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_4")
                .arguments("{\"questions\":[{\"question\":\"想验证什么？\",\"choices\":[{\"value\":\"画布操作\"},{\"value\":\"生成任务\"}]}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        Map<String, Object> first = (Map<String, Object>) ((List<?>) ex.getRequestEnvelope().get("questions")).get(0);
        List<String> choices = (List<String>) first.get("choices");
        assertEquals(List.of("画布操作", "生成任务"), choices);
    }

    @Test
    @SuppressWarnings("unchecked")
    void askUserToolFlattensChoiceItemChains() {
        // 实测形状：{"choice":"A","item":{"choice":"B","item":{"choice":"C"}}} 链式嵌套，应展开为 3 个独立选项。
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_5")
                .arguments("{\"questions\":[{\"question\":\"哪种方式？\",\"choices\":[{\"choice\":\"改机位参数\",\"item\":{\"choice\":\"重新生成分镜图\",\"item\":{\"choice\":\"打开配置面板手动改\"}}}]}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        Map<String, Object> first = (Map<String, Object>) ((List<?>) ex.getRequestEnvelope().get("questions")).get(0);
        List<String> choices = (List<String>) first.get("choices");
        assertEquals(List.of("改机位参数", "重新生成分镜图", "打开配置面板手动改"), choices);
    }

    @Test
    @SuppressWarnings("unchecked")
    void askUserToolFlattensNestedItemQuestions() {
        // 实测形状：questions[] 元素的 item 内嵌下一题，此前被静默丢弃。
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_6")
                .arguments("{\"questions\":[{\"question\":\"文本节点要写什么内容？\",\"reason\":\"确认写入文本\",\"item\":{\"question\":\"节点放在画布哪里？\",\"reason\":\"决定位置\"}}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        List<?> questions = (List<?>) ex.getRequestEnvelope().get("questions");
        assertEquals(2, questions.size());
        Map<String, Object> first = (Map<String, Object>) questions.get(0);
        Map<String, Object> second = (Map<String, Object>) questions.get(1);
        assertEquals("文本节点要写什么内容？", first.get("question"));
        assertEquals("节点放在画布哪里？", second.get("question"));
        assertEquals("决定位置", second.get("reason"));
    }
}
