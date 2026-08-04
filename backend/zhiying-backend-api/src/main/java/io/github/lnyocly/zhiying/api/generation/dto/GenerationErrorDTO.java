package io.github.lnyocly.zhiying.api.generation.dto;

public record GenerationErrorDTO(
        String code,
        String message,
        boolean retryable
) {
}
