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

    public record Subscription(boolean known, boolean terminal, Runnable unsubscribe) {
    }

    private static final Runnable NOOP = () -> {
    };

    private static final class Channel {
        final Deque<Entry> entries = new ArrayDeque<>();
        final List<Consumer<Entry>> subscribers = new ArrayList<>();
        volatile long seq = 0;
        volatile long closedSeq = 0;
        boolean evicted = false;
    }

    private record ClosedSnapshot(String runId, Channel channel, long closedSeq) {
    }

    private final ConcurrentHashMap<String, Channel> channels = new ConcurrentHashMap<>();
    private final AtomicLong closeOrder = new AtomicLong(0);

    public void publish(String runId, String type, Map<String, Object> payload) {
        while (true) {
            Channel channel = channels.computeIfAbsent(runId, key -> new Channel());
            synchronized (channel) {
                if (channel.evicted) {
                    continue;
                }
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
                break;
            }
        }
        evictClosed();
    }

    /** Whether any event was ever published for this run (and still retained). */
    public boolean isKnown(String runId) {
        Channel channel = channels.get(runId);
        return channel != null && channel.seq > 0;
    }

    /**
     * Replays entries with id &gt; afterId and registers a live subscriber atomically, so no
     * event is missed or duplicated between replay and subscription.
     *
     * @return unsubscribe handle
     */
    public Runnable subscribe(String runId, long afterId, Consumer<Entry> onEvent) {
        return openSubscription(runId, afterId, true, onEvent).unsubscribe();
    }

    /**
     * Atomically inspects channel state, replays entries with id &gt; afterId, and subscribes
     * only when the channel is still open. When {@code createIfUnknown} is false and no events
     * were published for {@code runId}, no empty channel is created.
     */
    public Subscription openSubscription(String runId, long afterId, boolean createIfUnknown, Consumer<Entry> onEvent) {
        while (true) {
            Channel channel = createIfUnknown
                    ? channels.computeIfAbsent(runId, key -> new Channel())
                    : channels.get(runId);
            if (channel == null) {
                return new Subscription(false, false, NOOP);
            }
            synchronized (channel) {
                if (channel.evicted) {
                    continue;
                }
                boolean known = channel.seq > 0;
                if (!known && !createIfUnknown) {
                    return new Subscription(false, false, NOOP);
                }
                for (Entry entry : channel.entries) {
                    if (entry.id() > afterId) onEvent.accept(entry);
                }
                if (channel.closedSeq > 0) {
                    return new Subscription(known, true, NOOP);
                }
                channel.subscribers.add(onEvent);
                Runnable unsubscribe = () -> {
                    synchronized (channel) {
                        channel.subscribers.remove(onEvent);
                        if (channel.seq == 0 && channel.subscribers.isEmpty() && !channel.evicted) {
                            channel.evicted = true;
                            channels.remove(runId, channel);
                        }
                    }
                };
                return new Subscription(known, false, unsubscribe);
            }
        }
    }

    int retainedChannelCount() {
        return channels.size();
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
        int removed = 0;
        for (ClosedSnapshot candidate : closed) {
            if (removed >= excess) break;
            synchronized (candidate.channel()) {
                if (!candidate.channel().subscribers.isEmpty() || candidate.channel().evicted) {
                    continue;
                }
                candidate.channel().evicted = true;
                if (channels.remove(candidate.runId(), candidate.channel())) {
                    removed++;
                }
            }
        }
    }
}
