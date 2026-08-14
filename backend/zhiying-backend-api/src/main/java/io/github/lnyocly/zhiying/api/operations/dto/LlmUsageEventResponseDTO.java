package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.Instant;

/**
 * One captured LLM call for the admin usage view.
 * Field names mirror {@code LlmUsagePort.LlmUsageEvent} so the admin
 * frontend JSON contract stays byte-identical.
 */
public record LlmUsageEventResponseDTO(
        long id,
        Instant timestamp,
        String requestId,
        String userId,
        String providerId,
        String modelId,
        Long inputTokens,
        Long outputTokens,
        Long cacheTokens,
        Long ttftMs,
        Long totalMs,
        String status,
        String errorMessage
) {
}
