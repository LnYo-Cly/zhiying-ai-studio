package io.github.lnyocly.zhiying.cases.agent;

import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

/**
 * In-memory per-run event channel backing the SSE endpoint. Events get monotonic ids per run
 * so a reconnect with {@code Last-Event-ID} replays exactly the missed tail.
 *
 * Subscriber callbacks run under the channel lock, so they must be non-blocking
 * (queue offers only).
 */
@Component
public class AgentRunEventBus {

    /** Terminal SSE types: the stream closes after delivering them and the channel becomes evictable. */
    public static final Set<String> TERMINAL_TYPES =
            Set.of("run.succeeded", "run.failed", "run.cancelled", "run.waiting_user",
                    "run.waiting_approval", "run.waiting_async");
    // ponytail: 256 retained run channels; closed channels are evicted oldest-first beyond that
    static final int MAX_CHANNELS = 256;
    static final int MAX_ENTRIES_PER_RUN = 2000;

    public record Entry(long id, String type, Map<String, Object> payload, Instant ts) {
    }

    private static final class Channel {
        final Deque<Entry> entries = new ArrayDeque<>();
        final List<Consumer<Entry>> subscribers = new ArrayList<>();
        long seq = 0;
        volatile long closedSeq = 0;
    }

    private record ClosedSnapshot(String runId, Channel channel, long closedSeq) {
    }

    private final ConcurrentHashMap<String, Channel> channels = new ConcurrentHashMap<>();
    private final AtomicLong closeOrder = new AtomicLong(0);

    public void publish(String runId, String type, Map<String, Object> payload) {
        Channel channel = channels.computeIfAbsent(runId, key -> new Channel());
        synchronized (channel) {
            channel.seq++;
            Entry entry = new Entry(channel.seq, type, payload, Instant.now());
            if (channel.entries.size() >= MAX_ENTRIES_PER_RUN) {
                channel.entries.pollFirst();
            }
            channel.entries.addLast(entry);
            for (Consumer<Entry> subscriber : channel.subscribers) {
                subscriber.accept(entry);
            }
            if (TERMINAL_TYPES.contains(type) && channel.closedSeq == 0) {
                channel.closedSeq = closeOrder.incrementAndGet();
            }
        }
        evictClosed();
    }

    /** Whether any event was ever published for this run. */
    public boolean isKnown(String runId) {
        return channels.containsKey(runId);
    }

    /**
     * Replays entries with id &gt; afterId and registers a live subscriber atomically, so no
     * event is missed or duplicated between replay and subscription.
     *
     * @return unsubscribe handle
     */
    public Runnable subscribe(String runId, long afterId, Consumer<Entry> onEvent) {
        Channel channel = channels.computeIfAbsent(runId, key -> new Channel());
        synchronized (channel) {
            for (Entry entry : channel.entries) {
                if (entry.id() > afterId) onEvent.accept(entry);
            }
            channel.subscribers.add(onEvent);
        }
        return () -> {
            synchronized (channel) {
                channel.subscribers.remove(onEvent);
            }
        };
    }

    private void evictClosed() {
        int excess = channels.size() - MAX_CHANNELS;
        if (excess <= 0) return;
        List<ClosedSnapshot> closed = new ArrayList<>();
        for (Map.Entry<String, Channel> entry : channels.entrySet()) {
            long closedSeq = entry.getValue().closedSeq;
            if (closedSeq > 0) {
                closed.add(new ClosedSnapshot(entry.getKey(), entry.getValue(), closedSeq));
            }
        }
        if (closed.isEmpty()) return;
        closed.sort(Comparator.comparingLong(ClosedSnapshot::closedSeq));
        int toRemove = Math.min(excess, closed.size());
        for (int i = 0; i < toRemove; i++) {
            ClosedSnapshot candidate = closed.get(i);
            channels.remove(candidate.runId(), candidate.channel());
        }
    }
}
