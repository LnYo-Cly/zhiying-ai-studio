package io.github.lnyocly.zhiying.api.operations.dto;

import java.util.List;

/**
 * Paged recent LLM usage events for the admin usage view.
 */
public record LlmUsagePageResponseDTO(
        List<LlmUsageEventResponseDTO> items,
        long total,
        int page,
        int size
) {
}
