package io.github.lnyocly.zhiying.trigger.http.monitor;

import java.util.List;

public record RequestLogPage(
        List<RequestLog> items,
        long total,
        int page,
        int size
) {
}
