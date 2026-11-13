package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

/** Effective thinking preference for one model; levels are lowercase wire values. */
public record ThinkingPreferenceResponseDTO(
        String modelId,
        String level,
        boolean supported,
        List<String> levels
) {
}
