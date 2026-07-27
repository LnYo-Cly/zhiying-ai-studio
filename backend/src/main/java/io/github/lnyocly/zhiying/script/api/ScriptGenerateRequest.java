package io.github.lnyocly.zhiying.script.api;

import jakarta.validation.constraints.NotBlank;

/**
 * Request payload for script (storyboard) generation.
 * {@code style} and {@code modelId} are optional; {@code modelId} defaults to {@code minimax-m3}.
 */
public record ScriptGenerateRequest(
        @NotBlank String context,
        String style,
        String modelId
) {
}
