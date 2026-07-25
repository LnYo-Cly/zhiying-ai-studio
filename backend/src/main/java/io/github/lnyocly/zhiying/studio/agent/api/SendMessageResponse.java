package io.github.lnyocly.zhiying.studio.agent.api;

public record SendMessageResponse(
        AgentMessageResponse message,
        AgentRunResponse run,
        String streamUrl
) {
}
