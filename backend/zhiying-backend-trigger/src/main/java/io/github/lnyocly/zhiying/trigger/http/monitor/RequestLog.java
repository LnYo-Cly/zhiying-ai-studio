package io.github.lnyocly.zhiying.trigger.http.monitor;

import java.time.Instant;

/**
 * One captured HTTP request entry, kept in-memory in {@link RequestLogStore}.
 */
public record RequestLog(
        long id,
        Instant timestamp,
        String requestId,
        String httpMethod,
        String handler,
        String path,
        String actorUserId,
        int status,
        long durationMs,
        String args,
        String result,
        String errorType,
        String errorMessage,
        String errorStack
) {
}
