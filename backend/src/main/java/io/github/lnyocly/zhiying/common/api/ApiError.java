package io.github.lnyocly.zhiying.common.api;

public record ApiError(
        String code,
        String message,
        boolean retryable,
        String requestId
) {
}
