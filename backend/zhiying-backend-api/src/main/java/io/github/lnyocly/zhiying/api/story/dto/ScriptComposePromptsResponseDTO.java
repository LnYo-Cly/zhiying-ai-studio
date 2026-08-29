package io.github.lnyocly.zhiying.api.story.dto;

import java.util.List;

/**
 * Response for G17 AI prompt composition: one full image-generation prompt per
 * requested shot number (missing shots are backfilled with empty prompts; the
 * list always matches the request order and length).
 */
public record ScriptComposePromptsResponseDTO(
        List<ComposedPromptDTO> prompts,
        String model
) {
    public ScriptComposePromptsResponseDTO {
        prompts = prompts == null ? List.of() : prompts;
    }

    public record ComposedPromptDTO(int number, String prompt) {
        public ComposedPromptDTO {
            prompt = prompt == null ? "" : prompt;
        }
    }
}
