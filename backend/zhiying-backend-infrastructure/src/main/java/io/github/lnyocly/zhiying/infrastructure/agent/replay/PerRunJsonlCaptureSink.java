package io.github.lnyocly.zhiying.infrastructure.agent.replay;

import io.github.lnyocly.ai4j.agent.replay.IoCaptureSink;
import io.github.lnyocly.ai4j.agent.replay.JsonlIoCaptureSink;
import io.github.lnyocly.ai4j.agent.replay.NodeIoRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Routes capture records to one JSONL file per ai4j run under {@code <dir>/<yyyy-MM-dd>/<runId>.jsonl}.
 * The agent builder is cached per route, so a single routing sink fronts per-run files;
 * day directories keep retention a plain "delete old day folders" job.
 */
public class PerRunJsonlCaptureSink implements IoCaptureSink {

    private static final Logger log = LoggerFactory.getLogger(PerRunJsonlCaptureSink.class);

    private final Path root;
    private final ConcurrentHashMap<String, JsonlIoCaptureSink> byRun = new ConcurrentHashMap<>();

    public PerRunJsonlCaptureSink(Path root) throws IOException {
        this.root = root;
        Files.createDirectories(root);
    }

    @Override
    public void capture(NodeIoRecord record) {
        if (record == null || record.getRunId() == null || record.getRunId().isBlank()) return;
        try {
            byRun.computeIfAbsent(record.getRunId(), runId -> open(runId)).capture(record);
        } catch (Exception exception) {
            log.warn("agent io capture failed for run {}: {}", record.getRunId(), exception.getMessage());
        }
    }

    /** Closes (and forgets) the sink of a finished run; called by the gateway after each turn. */
    public void closeRun(String runId) {
        JsonlIoCaptureSink sink = byRun.remove(runId);
        if (sink != null) {
            try {
                sink.close();
            } catch (Exception ignored) {
                // file already flushed per record; close failure loses nothing
            }
        }
    }

    @Override
    public void close() {
        for (String runId : byRun.keySet()) {
            closeRun(runId);
        }
    }

    private JsonlIoCaptureSink open(String runId) {
        try {
            Path dayDir = root.resolve(LocalDate.now().toString());
            Files.createDirectories(dayDir);
            return new JsonlIoCaptureSink(dayDir.resolve(runId + ".jsonl"));
        } catch (IOException exception) {
            throw new IllegalStateException("cannot open capture file for run " + runId, exception);
        }
    }

    // ponytail: query surface unused on the live-capture path (only capture() is wired);
    // replay reads files via JsonlIoCaptureSink.load directly.
    @Override
    public List<NodeIoRecord> records() {
        return List.of();
    }

    @Override
    public List<NodeIoRecord> records(NodeIoRecord.NodeType type) {
        return List.of();
    }

    @Override
    public NodeIoRecord find(String recordId) {
        return null;
    }

    @Override
    public int size() {
        return 0;
    }
}
