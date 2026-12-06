package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageEvent;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsagePage;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageQuery;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReferenceArray;
import java.util.function.Predicate;

/**
 * Bounded in-memory ring buffer of the most recent LLM usage events (newest ~1000).
 * Thread-safe, never blocks writers. Lost on restart — the durable view is {@code llm_usage_daily}.
 */
@Component
public class LlmUsageStore {

    private static final int CAPACITY = 1000;

    private final AtomicReferenceArray<LlmUsageEvent> ring = new AtomicReferenceArray<>(CAPACITY);
    private final AtomicLong head = new AtomicLong(0);
    private final AtomicLong idGen = new AtomicLong(0);

    public void add(LlmUsageEvent event) {
        long slot = head.getAndIncrement() % CAPACITY;
        ring.set((int) slot, event);
    }

    public long nextId() {
        return idGen.incrementAndGet();
    }

    public LlmUsagePage snapshot(LlmUsageQuery q, Predicate<LlmUsageEvent> filter) {
        long h = head.get();
        int start = (int) (h % CAPACITY);
        List<LlmUsageEvent> all = new ArrayList<>();
        for (int i = 0; i < CAPACITY; i++) {
            // walk newest-first
            int idx = (int) (((start - 1 - i) % CAPACITY + CAPACITY) % CAPACITY);
            LlmUsageEvent e = ring.get(idx);
            if (e == null) {
                continue;
            }
            if (filter.test(e)) {
                all.add(e);
            }
        }
        int total = all.size();
        int safePage = Math.max(1, q.page());
        int safeSize = Math.min(Math.max(1, q.size()), CAPACITY);
        long offset = (long) (safePage - 1) * safeSize;
        int from = (int) Math.min(offset, total);
        int to = (int) Math.min((long) from + safeSize, total);
        return new LlmUsagePage(all.subList(from, to), total, safePage, safeSize);
    }
}
