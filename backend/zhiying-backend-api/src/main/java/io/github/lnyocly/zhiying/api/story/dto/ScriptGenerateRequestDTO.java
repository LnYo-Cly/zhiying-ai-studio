package io.github.lnyocly.zhiying.api.story.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * Request payload for script (storyboard) generation.
 * {@code style} and {@code modelId} are optional; {@code modelId} defaults to {@code minimax-m3}.
 */
public record ScriptGenerateRequestDTO(
        @NotBlank String context,
        String style,
        String modelId
) {
}
