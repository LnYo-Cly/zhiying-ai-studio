package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.Choice;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.List;
import java.util.Map;

/**
 * ai4j 回合结束原因的归一化口径：ai4j 的 {@code AgentResult}/事件都不带结束原因，
 * 唯一来源是模型响应原文里的结束标记。
 *
 * <ul>
 *   <li>流式 chat（{@code ChatModelClient.StreamingSseListener.toResult}，2.8.1 源文件
 *       ChatModelClient.java:420）：raw 是 Map，带 {@code mode=chat.stream} 与
 *       {@code finishReason}；键在而值为空 = 流没有结束标记 → {@link #MISSING}。</li>
 *   <li>非流式 OpenAI chat（同文件 toModelResult）：raw 是 {@code ChatCompletionResponse}，
 *       取 {@code choices[0].finish_reason}。</li>
 *   <li>Anthropic messages 流式的 raw（MessagesModelClient.java:410-418）没有结束标记，
 *       返回 null（未知），不当作截断。</li>
 * </ul>
 */
final class AgentStopReason {

    static final String MISSING = AgentRuntimePort.AgentResult.STOP_REASON_MISSING;

    private AgentStopReason() {
    }

    static String of(Object rawResponse) {
        if (rawResponse instanceof Map<?, ?> raw) {
            Object finishReason = raw.get("finishReason");
            if (finishReason != null && !String.valueOf(finishReason).isBlank()) {
                return String.valueOf(finishReason);
            }
            // chat.stream 恒定带 finishReason 键（可能为 null）：声明了却没有值即断流。
            return "chat.stream".equals(raw.get("mode")) ? MISSING : null;
        }
        if (rawResponse instanceof ChatCompletionResponse response) {
            List<Choice> choices = response.getChoices();
            return choices == null || choices.isEmpty() ? null : choices.get(0).getFinishReason();
        }
        return null;
    }
}
