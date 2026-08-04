package io.github.lnyocly.zhiying.domain.generation.model;

public record GenerationError(
        String code,
        String message,
        boolean retryable
) {
}
