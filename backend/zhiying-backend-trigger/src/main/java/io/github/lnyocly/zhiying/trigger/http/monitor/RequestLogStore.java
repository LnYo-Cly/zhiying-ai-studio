package io.github.lnyocly.zhiying.trigger.http.monitor;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReferenceArray;
import java.util.function.Predicate;

/**
 * Thread-safe bounded ring buffer keeping the newest {@value #CAPACITY} request logs.
 * Writers never block; reads are best-effort snapshots (no lock) - acceptable for a monitor.
 */
@Component
public class RequestLogStore {

    private static final int CAPACITY = 1000;

    private final AtomicReferenceArray<RequestLog> buffer = new AtomicReferenceArray<>(CAPACITY);
    // ponytail: monotonic ever-increasing head; plain modulo is safe since head is always >= 0
    private final AtomicLong head = new AtomicLong(0);
    private final AtomicLong idGen = new AtomicLong(0);

    public long nextId() {
        return idGen.incrementAndGet();
    }

    public void add(RequestLog entry) {
        int idx = (int) (head.getAndIncrement() % CAPACITY);
        buffer.set(idx, entry);
    }

    public RequestLogPage snapshot(int page, int size, Predicate<RequestLog> filter) {
        long h = head.get();
        long total = Math.min(h, CAPACITY);
        List<RequestLog> matches = new ArrayList<>();
        long start = Math.max(0, h - total);
        // newest first
        for (long i = h - 1; i >= start; i--) {
            RequestLog e = buffer.get((int) (i % CAPACITY));
            if (e != null && filter.test(e)) {
                matches.add(e);
            }
        }
        int filtered = matches.size();
        int from = Math.max(0, (page - 1) * size);
        int to = Math.min(from + size, filtered);
        List<RequestLog> pageItems = from < filtered
                ? new ArrayList<>(matches.subList(from, to))
                : List.of();
        return new RequestLogPage(pageItems, filtered, page, size);
    }

    public long count() {
        return Math.min(head.get(), CAPACITY);
    }
}
