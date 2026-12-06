package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageEvent;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsagePage;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageQuery;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LlmUsageStoreTest {

    @Test
    void nonPositiveAndOverflowPagingReturnBoundedPagesWithoutThrowing() {
        LlmUsageStore store = new LlmUsageStore();
        store.add(new LlmUsageEvent(
                store.nextId(), Instant.now(), "req-1", "u-1", "openai", "gpt-4o",
                10L, 20L, null, null, 100L, "ok", null));
        store.add(new LlmUsageEvent(
                store.nextId(), Instant.now(), "req-2", "u-1", "openai", "gpt-4o",
                15L, 25L, null, null, 120L, "ok", null));

        LlmUsagePage nonPositive = store.snapshot(new LlmUsageQuery(0, -5, null, null, null, null), e -> true);
        assertEquals(1, nonPositive.page());
        assertEquals(1, nonPositive.size());
        assertEquals(2L, nonPositive.total());
        assertEquals(1, nonPositive.items().size());
        assertEquals("req-2", nonPositive.items().get(0).requestId());

        LlmUsagePage overflow = store.snapshot(
                new LlmUsageQuery(Integer.MAX_VALUE, 50, null, null, null, null), e -> true);
        assertEquals(Integer.MAX_VALUE, overflow.page());
        assertEquals(50, overflow.size());
        assertEquals(2L, overflow.total());
        assertTrue(overflow.items().isEmpty());
    }
}
