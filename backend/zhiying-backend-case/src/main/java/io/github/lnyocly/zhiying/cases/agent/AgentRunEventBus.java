package io.github.lnyocly.zhiying.cases.agent;

import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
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

    /** Terminal SSE types: the stream closes after delivering them. */
    public static final Set<String> TERMINAL_TYPES =
            Set.of("run.succeeded", "run.failed", "run.cancelled", "run.waiting_user");
    // ponytail: 256 retained run channels; closed channels are evicted oldest-first beyond that
    private static final int MAX_CHANNELS = 256;
    private static final int MAX_ENTRIES_PER_RUN = 2000;

    public record Entry(long id, String type, Map<String, Object> payload, Instant ts) {
    }

    private static final class Channel {
        final List<Entry> entries = new ArrayList<>();
        final List<Consumer<Entry>> subscribers = new ArrayList<>();
        long seq = 0;
        long closedAt = 0;
    }

    private final ConcurrentHashMap<String, Channel> channels = new ConcurrentHashMap<>();

    public void publish(String runId, String type, Map<String, Object> payload) {
        Channel channel = channels.computeIfAbsent(runId, key -> new Channel());
        List<Entry> delivered = new ArrayList<>(1);
        synchronized (channel) {
            channel.seq++;
            Entry entry = new Entry(channel.seq, type, payload, Instant.now());
            if (channel.entries.size() >= MAX_ENTRIES_PER_RUN) {
                channel.entries.remove(0);
            }
            channel.entries.add(entry);
            for (Consumer<Entry> subscriber : channel.subscribers) {
                subscriber.accept(entry);
            }
            delivered.add(entry);
            if (TERMINAL_TYPES.contains(type) && channel.closedAt == 0) {
                channel.closedAt = System.currentTimeMillis();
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
        if (channels.size() <= MAX_CHANNELS) return;
        channels.entrySet().stream()
                .filter(e -> e.getValue().closedAt > 0)
                .sorted((a, b) -> Long.compare(a.getValue().closedAt, b.getValue().closedAt))
                .limit(channels.size() - MAX_CHANNELS)
                .forEach(e -> channels.remove(e.getKey(), e.getValue()));
    }
}
