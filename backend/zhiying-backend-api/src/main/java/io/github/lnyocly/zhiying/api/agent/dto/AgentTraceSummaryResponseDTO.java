package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;

/** Aggregate over root spans in [from, to]: error rate, p95 latency, token/cost totals. */
public record AgentTraceSummaryResponseDTO(
        Instant from,
        Instant to,
        Long traces,
        Long errorTraces,
        double errorRate,
        Long p95DurationMs,
        Long totalPromptTokens,
        Long totalCompletionTokens,
        Double totalCost,
        String currency
) {
}
