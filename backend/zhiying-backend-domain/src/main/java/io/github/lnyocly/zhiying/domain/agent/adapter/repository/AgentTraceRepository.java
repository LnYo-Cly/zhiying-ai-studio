package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Read-side access to persisted agent trace spans (studio-agent-api-v1 §11).
 * Rows are plain maps: the admin projection is a pass-through of span columns.
 */
public interface AgentTraceRepository {

    /**
     * Root spans (parent_span_id is null) aggregated per trace: duration, status, span count.
     */
    List<Map<String, Object>> listRoots(String userId, String sessionId, String runId, String status,
                                        boolean errorOnly, Instant from, Instant to, int offset, int limit);

    long countRoots(String userId, String sessionId, String runId, String status,
                    boolean errorOnly, Instant from, Instant to);

    List<Map<String, Object>> findByTraceId(String traceId);

    /**
     * Aggregate over root spans in [from, to]: trace/error counts, p95 duration, token/cost totals.
     */
    Map<String, Object> summarize(Instant from, Instant to);
}
