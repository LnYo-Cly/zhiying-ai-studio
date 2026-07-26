package io.github.lnyocly.zhiying.audio.api;

import jakarta.validation.constraints.NotBlank;

/**
 * TTS request payload. {@code voice}, {@code model} and {@code speed} are optional and fall back
 * to provider defaults (alloy / tts-1 / 1.0) when omitted.
 */
public record TtsRequest(
        @NotBlank String text,
        String voice,
        String model,
        Double speed
) {
}
