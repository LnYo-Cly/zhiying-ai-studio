package io.github.lnyocly.zhiying.infrastructure.agent.llm;

public record LlmChatResult(
        String text,
        String providerId,
        String modelId,
        String protocol,
        Integer inputTokens,
        Integer outputTokens,
        boolean live
) {
}
