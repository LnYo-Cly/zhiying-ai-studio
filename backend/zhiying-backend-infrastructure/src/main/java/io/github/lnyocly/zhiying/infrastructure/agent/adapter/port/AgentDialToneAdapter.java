package io.github.lnyocly.zhiying.infrastructure.agent.adapter.port;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.AnthropicMessagesDialTone;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.LlmChatResult;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

@Component
public class AgentDialToneAdapter implements AgentDialTonePort {
    private final AnthropicMessagesDialTone delegate;

    public AgentDialToneAdapter(AnthropicMessagesDialTone delegate) {
        this.delegate = delegate;
    }

    @Override
    public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) throws Exception {
        LlmChatResult result = delegate.chat(userId, modelId, userText, history);
        return new ChatResult(result.text(), result.providerId(), result.modelId(), result.protocol(),
                result.inputTokens(), result.outputTokens(), result.live());
    }
}
