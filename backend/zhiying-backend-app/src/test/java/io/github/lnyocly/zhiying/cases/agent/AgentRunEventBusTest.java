package io.github.lnyocly.zhiying.cases.agent;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The bus backs the SSE endpoint: replay-after-id and atomic subscribe are load-bearing. */
class AgentRunEventBusTest {

    @Test
    void replaysOnlyEventsAfterLastEventId() {
        AgentRunEventBus bus = new AgentRunEventBus();
        bus.publish("run_a", "run.started", Map.of());
        bus.publish("run_a", "assistant.delta", Map.of("text", "hi"));
        bus.publish("run_a", "run.succeeded", Map.of());

        List<AgentRunEventBus.Entry> received = new CopyOnWriteArrayList<>();
        bus.subscribe("run_a", 2, received::add);

        assertEquals(1, received.size());
        assertEquals("run.succeeded", received.get(0).type());
        assertEquals(3, received.get(0).id());
    }

    @Test
    void subscriberSeesLiveEventsAndStopsAfterUnsubscribe() {
        AgentRunEventBus bus = new AgentRunEventBus();
        List<AgentRunEventBus.Entry> received = new CopyOnWriteArrayList<>();
        Runnable unsubscribe = bus.subscribe("run_b", 0, received::add);

        bus.publish("run_b", "run.started", Map.of());
        unsubscribe.run();
        bus.publish("run_b", "assistant.delta", Map.of("text", "after"));

        assertEquals(1, received.size());
        assertEquals("run.started", received.get(0).type());
    }

    @Test
    void unknownRunIsNotKnownUntilPublished() {
        AgentRunEventBus bus = new AgentRunEventBus();
        assertFalse(bus.isKnown("run_missing"));
        bus.publish("run_missing", "run.started", Map.of());
        assertTrue(bus.isKnown("run_missing"));
    }

    @Test
    void evictsWaitingApprovalAndWaitingAsyncChannelsOnceOverCapacity() {
        AgentRunEventBus bus = new AgentRunEventBus();
        int total = AgentRunEventBus.MAX_CHANNELS + 4;
        for (int i = 0; i < total; i++) {
            String runId = "run_wait_" + i;
            String terminal = (i % 2 == 0) ? "run.waiting_approval" : "run.waiting_async";
            bus.publish(runId, "run.started", Map.of());
            bus.publish(runId, terminal, Map.of());
        }

        // 最早关闭的 4 个 approval/async 等待通道必须已被逐出，不再常驻内存泄漏
        for (int i = 0; i < 4; i++) {
            assertFalse(bus.isKnown("run_wait_" + i), "oldest closed channel run_wait_" + i + " should be evicted");
        }
        assertTrue(bus.isKnown("run_wait_" + (total - 1)), "most recent channel should still be retained");
    }

    @Test
    void ringBufferRetainsLatestEntriesInOrder() {
        AgentRunEventBus bus = new AgentRunEventBus();
        int total = AgentRunEventBus.MAX_ENTRIES_PER_RUN + 5;
        for (int i = 1; i <= total; i++) {
            bus.publish("run_ring", "assistant.delta", Map.of("seq", i));
        }

        List<AgentRunEventBus.Entry> received = new CopyOnWriteArrayList<>();
        bus.subscribe("run_ring", 0, received::add);

        assertEquals(AgentRunEventBus.MAX_ENTRIES_PER_RUN, received.size());
        assertEquals(6, received.get(0).id());
        assertEquals(total, received.get(received.size() - 1).id());
    }

    @Test
    void unsubscribedEmptyChannelDoesNotPoisonIsKnownOrLeak() {
        AgentRunEventBus bus = new AgentRunEventBus();
        Runnable unsubscribe = bus.subscribe("run_ghost", 0, entry -> { });

        assertFalse(bus.isKnown("run_ghost"), "subscribing before publish must not mark run known");
        unsubscribe.run();
        assertFalse(bus.isKnown("run_ghost"));
        assertEquals(0, bus.retainedChannelCount(), "empty unsubscribed channel must be reclaimed");
    }

    @Test
    void openSubscriptionWithoutCreateDoesNotAllocateChannel() {
        AgentRunEventBus bus = new AgentRunEventBus();
        AgentRunEventBus.Subscription sub = bus.openSubscription("run_absent", 0, false, entry -> { });

        assertFalse(sub.known());
        assertFalse(sub.terminal());
        assertEquals(0, bus.retainedChannelCount());
    }

    @Test
    void openSubscriptionOnTerminalRunMarksTerminalWithoutRetainingSubscriber() {
        AgentRunEventBus bus = new AgentRunEventBus();
        bus.publish("run_done", "run.started", Map.of());
        bus.publish("run_done", "run.succeeded", Map.of());

        List<AgentRunEventBus.Entry> received = new CopyOnWriteArrayList<>();
        AgentRunEventBus.Subscription sub = bus.openSubscription("run_done", 2, true, received::add);

        assertTrue(sub.known());
        assertTrue(sub.terminal());
        assertTrue(received.isEmpty());
        // Channel has no active subscribers, so eviction can reclaim it when capacity fills.
        for (int i = 0; i < AgentRunEventBus.MAX_CHANNELS; i++) {
            String id = "run_fill_" + i;
            bus.publish(id, "run.started", Map.of());
            bus.publish(id, "run.succeeded", Map.of());
        }
        assertFalse(bus.isKnown("run_done"));
    }
}
