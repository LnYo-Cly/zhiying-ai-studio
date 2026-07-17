package io.github.lnyocly.zhiying.generation.domain;

public record GenerationError(
        String code,
        String message,
        boolean retryable
) {
}
