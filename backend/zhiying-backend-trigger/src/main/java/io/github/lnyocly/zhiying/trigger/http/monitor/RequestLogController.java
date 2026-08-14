package io.github.lnyocly.zhiying.trigger.http.monitor;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Read-only view over {@link RequestLogStore}. Auth enforced on /api/v1/admin/** by SaTokenSecurityConfig.
 */
@RestController
@RequestMapping("/api/v1/admin/request-logs")
@RequiredArgsConstructor
public class RequestLogController {

    private final RequestLogStore store;

    @GetMapping
    public RequestLogPage list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(required = false) String method,
            @RequestParam(required = false) Integer status,
            @RequestParam(required = false) String q
    ) {
        int p = page < 1 ? 1 : page;
        int s = size < 1 ? 1 : Math.min(size, 200);
        String m = (method == null || method.isBlank()) ? null : method.toUpperCase();
        String query = (q == null || q.isBlank()) ? null : q.toLowerCase();

        return store.snapshot(p, s, log -> {
            if (m != null && (log.httpMethod() == null || !log.httpMethod().equalsIgnoreCase(m))) {
                return false;
            }
            if (status != null && log.status() != status) {
                return false;
            }
            if (query != null) {
                return contains(log.path(), query)
                        || contains(log.handler(), query)
                        || contains(log.requestId(), query)
                        || contains(log.errorMessage(), query)
                        || contains(log.actorUserId(), query);
            }
            return true;
        });
    }

    private static boolean contains(String v, String query) {
        return v != null && v.toLowerCase().contains(query);
    }
}
