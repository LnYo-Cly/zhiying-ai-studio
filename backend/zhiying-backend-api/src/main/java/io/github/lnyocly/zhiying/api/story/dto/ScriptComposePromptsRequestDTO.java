package io.github.lnyocly.zhiying.api.story.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/**
 * Request payload for G17 AI prompt composition: one batch of shots (≤12,
 * larger sets are split client-side) to be turned into full image-generation
 * prompts by the LLM in a single call.
 */
public record ScriptComposePromptsRequestDTO(
        @Valid @NotEmpty List<ComposeShotDTO> shots,
        /** Optional style context sentence (style-ref title + worldbook style). */
        String styleContext,
        /** Optional scene heading prefix, e.g. "INT. 天台 - 夜". */
        String sceneHeading,
        /** Optional project id (reserved for billing/ownership checks). */
        String projectId,
        /** Optional model id; defaults to the script default model. */
        String modelId
) {

    /**
     * A shot to compose a prompt for. Enum-like fields are tolerated with
     * fallbacks (same convention as the structured storyboard parser).
     */
    public record ComposeShotDTO(
            int number,
            String shotSize,
            String cameraAngle,
            String cameraMove,
            Integer focalLength,
            String visual,
            String lighting,
            String performance,
            String dialogue,
            String sfx,
            Double durationSeconds
    ) {
    }
}
