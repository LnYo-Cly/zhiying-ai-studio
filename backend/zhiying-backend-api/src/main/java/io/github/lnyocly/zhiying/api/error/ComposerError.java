package io.github.lnyocly.zhiying.api.error;

import java.util.Map;

public record ComposerError(
        String code,
        String message,
        boolean retryable,
        String requestId,
        Map<String, Object> details
) {
}
