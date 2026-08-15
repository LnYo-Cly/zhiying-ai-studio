package io.github.lnyocly.zhiying.infrastructure.agent.trace;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.trace.TraceExporter;
import io.github.lnyocly.ai4j.agent.trace.TraceSpan;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentTraceSpanDao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Persists ai4j TraceSpans into agent_trace_span (contract §11.1). run_id/session_id are
 * taken from span attributes (ai4j ids); user_id is resolved via agent_session.ai4j_session_id.
 * A persistence failure must never break the user's chat turn, so it is logged and dropped.
 */
public class JdbcAgentTraceExporter implements TraceExporter {

    private static final Logger log = LoggerFactory.getLogger(JdbcAgentTraceExporter.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<List<Map<String, Object>>> EVENT_LIST = new TypeReference<>() {
    };

    private final IAgentTraceSpanDao dao;
    // ponytail: unbounded per-process map; clear when it exceeds 10k sessions if memory matters
    private final ConcurrentHashMap<String, String> sessionUserCache = new ConcurrentHashMap<>();

    public JdbcAgentTraceExporter(IAgentTraceSpanDao dao) {
        this.dao = dao;
    }

    @Override
    public void export(TraceSpan span) {
        try {
            Map<String, Object> row = new HashMap<>();
            row.put("traceId", span.getTraceId());
            row.put("spanId", span.getSpanId());
            row.put("parentSpanId", span.getParentSpanId());
            Map<String, Object> attributes = span.getAttributes() == null ? Map.of() : span.getAttributes();
            String runId = text(attributes.get("runId"));
            String sessionId = text(attributes.get("sessionId"));
            row.put("runId", runId);
            row.put("sessionId", sessionId);
            row.put("userId", resolveUserId(sessionId));
            row.put("name", span.getName() == null ? "unknown" : span.getName());
            row.put("type", span.getType() == null ? "RUN" : span.getType().name());
            row.put("status", span.getStatus() == null ? "OK" : span.getStatus().name());
            row.put("error", span.getError());
            row.put("startMs", span.getStartTime());
            row.put("endMs", span.getEndTime());
            row.put("attributesJson", write(attributes));
            row.put("eventsJson", writeEvents(span));
            row.put("metricsJson", span.getMetrics() == null ? "{}" : write(span.getMetrics()));
            row.put("createdAt", Instant.ofEpochMilli(span.getStartTime()));
            dao.insert(row);
        } catch (Exception exception) {
            log.warn("agent trace span export failed: {}", exception.getMessage());
        }
    }

    private String resolveUserId(String ai4jSessionId) {
        if (ai4jSessionId == null || ai4jSessionId.isBlank()) return null;
        String cached = sessionUserCache.get(ai4jSessionId);
        if (cached != null) return cached;
        String userId = dao.findUserIdByAi4jSession(ai4jSessionId);
        if (userId != null) {
            if (sessionUserCache.size() > 10_000) sessionUserCache.clear();
            sessionUserCache.put(ai4jSessionId, userId);
        }
        return userId;
    }

    private String writeEvents(TraceSpan span) {
        if (span.getEvents() == null || span.getEvents().isEmpty()) return "[]";
        List<Map<String, Object>> events = span.getEvents().stream()
                .map(event -> {
                    Map<String, Object> out = new LinkedHashMap<String, Object>();
                    out.put("timestamp", event.getTimestamp());
                    out.put("name", event.getName());
                    out.put("attributes", event.getAttributes() == null ? Map.of() : event.getAttributes());
                    return out;
                })
                .toList();
        try {
            return JSON.writeValueAsString(events);
        } catch (Exception exception) {
            return "[]";
        }
    }

    private String write(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception exception) {
            return "{}";
        }
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
