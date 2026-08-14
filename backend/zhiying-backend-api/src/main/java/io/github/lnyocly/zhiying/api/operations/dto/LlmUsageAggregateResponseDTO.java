package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.LocalDate;

/**
 * Daily LLM usage rollup for the admin usage view.
 * Field names mirror {@code LlmUsagePort.LlmUsageAggregate} components so the
 * admin frontend JSON contract stays byte-identical.
 */
public record LlmUsageAggregateResponseDTO(
        LocalDate day,
        String userId,
        String providerId,
        String modelId,
        long requestCount,
        long inputTokens,
        long outputTokens,
        long cacheTokens,
        long errorCount,
        long latencyMsSum,
        long latencyMsMax
) {
}
