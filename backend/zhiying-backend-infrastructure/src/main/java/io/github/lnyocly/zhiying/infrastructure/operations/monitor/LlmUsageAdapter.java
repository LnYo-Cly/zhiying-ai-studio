package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.ILlmUsageDao;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;

/**
 * Coordinates the two usage views: in-memory ring (recent raw) + {@code llm_usage_daily}
 * aggregate (durable). Aggregate upsert is best-effort — telemetry must never fail an LLM call.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class LlmUsageAdapter implements LlmUsagePort {

    private final LlmUsageStore store;
    private final ILlmUsageDao dao;

    @Override
    public void record(LlmUsageEvent e) {
        long id = store.nextId();
        store.add(new LlmUsageEvent(
                id, e.timestamp(), e.requestId(), e.userId(), e.providerId(), e.modelId(),
                e.inputTokens(), e.outputTokens(), e.cacheTokens(), e.ttftMs(), e.totalMs(),
                e.status(), e.errorMessage()));
        try {
            String user = isBlank(e.userId()) ? "unknown" : e.userId();
            boolean isError = !"ok".equalsIgnoreCase(e.status());
            dao.upsertIncrement(
                    user, nullToEmpty(e.providerId()), nullToEmpty(e.modelId()),
                    1, orZero(e.inputTokens()), orZero(e.outputTokens()), orZero(e.cacheTokens()),
                    isError ? 1 : 0,
                    orZero(e.totalMs()), orZero(e.totalMs()));
        } catch (Exception ex) {
            log.warn("llm_usage_daily upsert failed: {}", ex.toString());
        }
    }

    @Override
    public LlmUsagePage queryRecent(LlmUsageQuery q) {
        LlmUsageQuery query = new LlmUsageQuery(
                q.page() < 1 ? 1 : q.page(),
                q.size() < 1 ? 50 : Math.min(q.size(), 200),
                q.userId(), q.providerId(), q.modelId(), q.status());
        return store.snapshot(query, e ->
                match(e.userId(), query.userId())
                        && match(e.providerId(), query.providerId())
                        && match(e.modelId(), query.modelId())
                        && (isBlank(query.status()) || query.status().equalsIgnoreCase(e.status())));
    }

    @Override
    public List<LlmUsageAggregate> queryAggregates(LlmUsageAggregateQuery q) {
        LocalDate to = q.to() != null ? q.to() : LocalDate.now();
        LocalDate from = q.from() != null ? q.from() : to.minusDays(30);
        return dao.selectAggregates(from, to, q.userId(), q.modelId()).stream()
                .map(r -> new LlmUsageAggregate(
                        r.day(), r.userId(), r.providerId(), r.modelId(),
                        r.requestCount(), r.inputTokens(), r.outputTokens(), r.cacheTokens(),
                        r.errorCount(), r.latencyMsSum(), r.latencyMsMax()))
                .toList();
    }

    private static boolean match(String value, String filter) {
        return isBlank(filter) || (value != null && value.equalsIgnoreCase(filter));
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }

    private static long orZero(Long v) {
        return v == null ? 0L : v;
    }
}
