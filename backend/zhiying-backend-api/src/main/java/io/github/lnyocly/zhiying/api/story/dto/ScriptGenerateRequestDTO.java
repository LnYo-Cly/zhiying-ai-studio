package io.github.lnyocly.zhiying.api.story.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * Request payload for script (storyboard) generation.
 * {@code style} and {@code modelId} are optional; {@code modelId} defaults to {@code agnes-2.5-flash}.
 * {@code contextAssets} is an optional canvas-asset description used for character consistency.
 * {@code structured} = true selects the V2 scene/shot layered response.
 */
public record ScriptGenerateRequestDTO(
        @NotBlank String context,
        String style,
        String modelId,
        String contextAssets,
        Boolean structured
) {
}
