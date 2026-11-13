package io.github.lnyocly.zhiying.api.agent.dto;

/**
 * Session-level usage surface (Y3-PR1, design §6.2). Null token buckets mean the
 * provider never reported that bucket for any turn — the UI renders 「—」.
 */
public record AgentUsageResponseDTO(
        String sessionId,
        Totals totals,
        LastTurn lastTurn
) {

    public record Totals(
            Long inputTokens,
            Long outputTokens,
            Long cacheReadTokens,
            Long cacheCreationTokens,
            Long reasoningTokens,
            long turns,
            long creditsCharged
    ) {
    }

    public record LastTurn(
            String runId,
            Long inputTokens,
            Long outputTokens,
            Long cacheReadTokens,
            Long cacheCreationTokens,
            Long reasoningTokens,
            long creditsCharged
    ) {
    }
}
