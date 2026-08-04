package io.github.lnyocly.zhiying.api.story.dto;

import java.util.List;

/**
 * Response for script generation. When parsing succeeds, {@code shots} contains the
 * structured storyboard and {@code rawText} is null. When parsing fails, {@code shots}
 * is empty and {@code rawText} carries the original LLM output so the caller can inspect it.
 */
public record ScriptGenerateResponseDTO(
        List<ScriptShotDto> shots,
        String model,
        String rawText
) {

    /** A single storyboard shot. */
    public record ScriptShotDto(
            int number,
            String shotType,
            String cameraMove,
            String visual,
            String dialogue,
            int duration
    ) {
    }
}
