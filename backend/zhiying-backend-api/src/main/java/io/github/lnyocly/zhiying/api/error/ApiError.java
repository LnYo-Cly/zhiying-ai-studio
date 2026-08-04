package io.github.lnyocly.zhiying.api.error;

public record ApiError(
        String code,
        String message,
        boolean retryable,
        String requestId
) {
}
