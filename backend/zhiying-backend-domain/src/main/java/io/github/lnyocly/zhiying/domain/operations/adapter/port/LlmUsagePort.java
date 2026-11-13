package io.github.lnyocly.zhiying.domain.operations.adapter.port;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * LLM usage telemetry — complements {@code zy_credit_ledger} (which owns cost) with the
 * per-request detail and aggregate rollup the ledger does not store: tokens, latency, errors.
 *
 * <p>Raw recent events are kept in-memory (ring buffer, newest ~1000); the durable view is the
 * daily aggregate. Cache-token and TTFT fields are reserved hooks (not wired yet).
 */
public interface LlmUsagePort {

    void record(LlmUsageEvent event);

    LlmUsagePage queryRecent(LlmUsageQuery query);

    List<LlmUsageAggregate> queryAggregates(LlmUsageAggregateQuery query);

    /** One captured LLM call. */
    record LlmUsageEvent(
            long id,
            Instant timestamp,
            String requestId,
            String userId,
            String providerId,
            String modelId,
            Long inputTokens,
            Long outputTokens,
            Long cacheTokens,   // provider-reported cache read + write; null when unreported
            Long ttftMs,        // reserved (TODO: streaming first-token); null when N/A
            Long totalMs,
            String status,      // "ok" | "error"
            String errorMessage
    ) {}

    record LlmUsagePage(List<LlmUsageEvent> items, long total, int page, int size) {}

    record LlmUsageQuery(
            int page, int size,
            String userId, String providerId, String modelId, String status
    ) {}

    record LlmUsageAggregate(
            LocalDate day,
            String userId,
            String providerId,
            String modelId,
            long requestCount,
            long inputTokens,
            long outputTokens,
            long cacheTokens,
            long errorCount,
            long latencyMsSum,
            long latencyMsMax
    ) {
        public double latencyAvgMs() {
            return requestCount > 0 ? (double) latencyMsSum / requestCount : 0d;
        }
    }

    record LlmUsageAggregateQuery(LocalDate from, LocalDate to, String userId, String modelId) {}
}
