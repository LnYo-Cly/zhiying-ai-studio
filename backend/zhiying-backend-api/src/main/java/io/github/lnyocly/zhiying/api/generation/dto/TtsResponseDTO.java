package io.github.lnyocly.zhiying.api.generation.dto;

/**
 * TTS response. {@code audioBase64} is the raw audio bytes encoded as Base64 so the frontend can
 * play it via {@code data:audio/<format>;base64,...} without a second round-trip.
 */
public record TtsResponseDTO(
        String audioBase64,
        String format,
        String model,
        String voice
) {
}
