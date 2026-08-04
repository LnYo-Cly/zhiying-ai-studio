package io.github.lnyocly.zhiying.api.agent.dto;

public record SendMessageResponseDTO(
        AgentMessageResponseDTO message,
        AgentRunResponseDTO run,
        String streamUrl
) {
}
