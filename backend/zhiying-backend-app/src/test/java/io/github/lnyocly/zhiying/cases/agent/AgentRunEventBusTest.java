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
}
