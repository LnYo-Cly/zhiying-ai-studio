package io.github.lnyocly.zhiying.api.generation.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * TTS request payload. {@code voice}, {@code model} and {@code speed} are optional and fall back
 * to provider defaults (alloy / tts-1 / 1.0) when omitted.
 */
public record TtsRequestDTO(
        @NotBlank String text,
        String voice,
        String model,
        Double speed
) {
}
