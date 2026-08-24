package io.github.lnyocly.zhiying.api.story.dto;

import java.util.List;

/**
 * V2 response for structured script generation: scenes with nested shots.
 * {@code rawText} is null on success and carries the raw LLM output on failure.
 */
public record ScriptGenerateResponseV2(
        List<SceneSectionDto> scenes,
        String model,
        String rawText
) {
    public ScriptGenerateResponseV2 {
        scenes = scenes == null ? List.of() : scenes;
    }
}
