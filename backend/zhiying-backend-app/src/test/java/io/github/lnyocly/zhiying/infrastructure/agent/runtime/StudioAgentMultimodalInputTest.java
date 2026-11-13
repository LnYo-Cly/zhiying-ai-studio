package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.Choice;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ai4j 结束原因的落地口径：流式 chat 回合的 raw 里带 finishReason（
 * ChatModelClient.java:420），非流式 OpenAI chat 响应带 choices[0].finish_reason。
 * 流式声明了该位却没有值 = 断流，映射为 {@code missing} 由 case 层判截断。
 */
class StudioAgentMultimodalInputTest {

    @Test
    void streamedChatFinishReasonIsCarriedThrough() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("mode", "chat.stream");
        raw.put("finishReason", "length");

        assertEquals("length", AgentStopReason.of(raw));
    }

    @Test
    void streamedChatWithoutFinishMarkerIsMissing() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("mode", "chat.stream");
        raw.put("finishReason", null);

        assertEquals(AgentStopReason.MISSING, AgentStopReason.of(raw));
    }

    @Test
    void messagesProtocolAndNullRawAreUnknown() {
        Map<String, Object> anthropicStream = new LinkedHashMap<>();
        anthropicStream.put("mode", "messages.stream");
        anthropicStream.put("outputText", "正文");

        assertNull(AgentStopReason.of(anthropicStream));
        assertNull(AgentStopReason.of(null));
    }

    @Test
    void nonStreamedOpenAiResponseExposesChoiceFinishReason() {
        Choice choice = new Choice();
        choice.setFinishReason("stop");
        ChatCompletionResponse response = new ChatCompletionResponse();
        response.setChoices(List.of(choice));

        assertEquals("stop", AgentStopReason.of(response));
    }

    @Test
    void imageAttachmentsProduceMultimodalUserMessage() {
        AgentRuntimePort.ChatRequest request = new AgentRuntimePort.ChatRequest(
                "ai4j_s1", "u1", "w1", "s1", "r1", "p1", "chat-model", "openai_chat_completions",
                "这张图怎么样", List.of("data:image/png;base64,AQID"), null, List.of(), null);

        Object input = StudioHarnessSliceSupport.agentInput(request);

        assertTrue(input instanceof Map, String.valueOf(input));
        Map<?, ?> message = (Map<?, ?>) input;
        assertEquals("message", message.get("type"));
        assertEquals("user", message.get("role"));
        List<?> content = (List<?>) message.get("content");
        assertEquals(2, content.size());
        assertEquals("input_text", ((Map<?, ?>) content.get(0)).get("type"));
        Map<?, ?> image = (Map<?, ?>) content.get(1);
        assertEquals("input_image", image.get("type"));
        assertEquals("data:image/png;base64,AQID", ((Map<?, ?>) image.get("image_url")).get("url"));
    }

    @Test
    void plainTurnKeepsStringInput() {
        AgentRuntimePort.ChatRequest request = new AgentRuntimePort.ChatRequest(
                "ai4j_s1", "u1", "w1", "s1", "r1", "p1", "chat-model", "openai_chat_completions",
                "纯文本", List.of(), null, List.of(), null);

        assertEquals("纯文本", StudioHarnessSliceSupport.agentInput(request));
    }
}
