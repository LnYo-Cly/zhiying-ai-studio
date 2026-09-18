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
        assertTrue(choiceLabels(first.get("choices")).contains("A"));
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
        assertTrue(choiceLabels(first.get("choices")).contains("16:9"));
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
        assertEquals(List.of("画布操作", "生成任务"), choiceLabels(first.get("choices")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void askUserToolSplitsLabelValueChoices() {
        // 实测形状：choices:[{"label":"Seedance 2.0（电影感）","value":"seedance-2.0"}]——
        // label 给用户看、value 是模型自设计的答案 token（模型 slug/节点 ID）。
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_7")
                .arguments("{\"questions\":[{\"question\":\"用哪个视频模型？\",\"choices\":[{\"label\":\"Seedance 2.0（电影感）\",\"value\":\"seedance-2.0\"},{\"label\":\"Veo 3.1（写实）\",\"value\":\"veo-3.1\"}]}]}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        Map<String, Object> first = (Map<String, Object>) ((List<?>) ex.getRequestEnvelope().get("questions")).get(0);
        List<Map<String, String>> choices = (List<Map<String, String>>) first.get("choices");
        assertEquals("Seedance 2.0（电影感）", choices.get(0).get("label"));
        assertEquals("seedance-2.0", choices.get(0).get("value"));
        // 顶层快照给用户看 label 而非机器 token
        assertTrue(ex.getChoices().contains("Seedance 2.0（电影感）"));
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
        assertEquals(List.of("改机位参数", "重新生成分镜图", "打开配置面板手动改"), choiceLabels(first.get("choices")));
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

    /** 归一化 choices（[{label,value}] 对或纯字符串）→ label 列表。 */
    private static List<String> choiceLabels(Object choices) {
        return ((List<?>) choices).stream()
                .map((item) -> item instanceof Map<?, ?> map ? String.valueOf(map.get("label")) : String.valueOf(item))
                .toList();
    }
}
