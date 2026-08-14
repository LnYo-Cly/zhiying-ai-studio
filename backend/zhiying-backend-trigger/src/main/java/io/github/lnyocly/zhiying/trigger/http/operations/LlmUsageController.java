package io.github.lnyocly.zhiying.trigger.http.operations;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageAggregate;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageAggregateQuery;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsagePage;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageQuery;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Read-only admin view over LLM usage. Auth enforced on /api/v1/admin/** by SaTokenSecurityConfig.
 */
@RestController
@RequestMapping("/api/v1/admin/llm-usage")
@RequiredArgsConstructor
public class LlmUsageController {

    private final LlmUsagePort port;

    @GetMapping("/recent")
    public LlmUsagePage recent(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String providerId,
            @RequestParam(required = false) String modelId,
            @RequestParam(required = false) String status) {
        return port.queryRecent(new LlmUsageQuery(page, size, userId, providerId, modelId, status));
    }

    @GetMapping("/aggregates")
    public List<LlmUsageAggregate> aggregates(
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to,
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String modelId) {
        return port.queryAggregates(new LlmUsageAggregateQuery(from, to, userId, modelId));
    }
}
