package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;
import java.util.Map;

/** One span of a trace tree; attributes/events/metrics are already masked at capture time. */
public record AgentTraceSpanResponseDTO(
        String spanId,
        String parentSpanId,
        String name,
        String type,
        String status,
        String error,
        Long startMs,
        Long endMs,
        Long durationMs,
        Map<String, Object> attributes,
        List<Map<String, Object>> events,
        Map<String, Object> metrics
) {
}
