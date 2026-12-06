package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceDetailResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceListItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTracePageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceReplayResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceSpanResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceSummaryResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentReplayPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentTraceRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Service
public class AgentTraceAdminCaseImpl implements IAgentTraceAdminCase {

    private static final int MAX_PAGE_SIZE = 100;

    private final AgentTraceRepository traces;
    private final AgentReplayPort replay;
    private final ObjectMapper objectMapper;

    public AgentTraceAdminCaseImpl(AgentTraceRepository traces, AgentReplayPort replay, ObjectMapper objectMapper) {
        this.traces = traces;
        this.replay = replay;
        this.objectMapper = objectMapper;
    }

    @Override
    public AgentTracePageResponseDTO list(String userId, String sessionId, String runId, String status,
                                          boolean errorOnly, Instant from, Instant to, int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        long rawOffset = (long) (current - 1) * size;
        long total = traces.countRoots(userId, sessionId, runId, status, errorOnly, from, to);
        if (rawOffset > Integer.MAX_VALUE) {
            return new AgentTracePageResponseDTO(List.of(), total, current, size);
        }
        List<AgentTraceListItemResponseDTO> items = traces.listRoots(userId, sessionId, runId, status,
                        errorOnly, from, to, (int) rawOffset, size).stream().map(this::toListItem).toList();
        return new AgentTracePageResponseDTO(items, total, current, size);
    }

    @Override
    public AgentTraceDetailResponseDTO detail(String traceId) {
        List<Map<String, Object>> rows = traces.findByTraceId(traceId);
        if (rows.isEmpty()) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "TRACE_NOT_FOUND", "trace not found: " + traceId, false);
        }
        List<AgentTraceSpanResponseDTO> spans = rows.stream().map(this::toSpan).toList();
        Map<String, Object> first = rows.get(0);
        return new AgentTraceDetailResponseDTO(
                text(first.get("traceId")), text(first.get("runId")), text(first.get("sessionId")),
                text(first.get("userId")), spans);
    }

    @Override
    public AgentTraceSummaryResponseDTO summary(Instant from, Instant to) {
        Instant toBound = to == null ? Instant.now() : to;
        Instant fromBound = from == null ? toBound.minusSeconds(7 * 24 * 3600) : from;
        Map<String, Object> row = traces.summarize(fromBound, toBound);
        long total = number(row.get("traces"), 0);
        long errors = number(row.get("errorTraces"), 0);
        return new AgentTraceSummaryResponseDTO(
                fromBound, toBound,
                total, errors,
                total == 0 ? 0d : (double) errors / total,
                number(row.get("p95DurationMs"), 0),
                number(row.get("totalPromptTokens"), 0),
                number(row.get("totalCompletionTokens"), 0),
                row.get("totalCost") instanceof Number cost ? cost.doubleValue() : 0d,
                text(row.get("currency")));
    }

    @Override
    public AgentTraceReplayResponseDTO replay(String runId) {
        List<Map<String, Object>> steps;
        try {
            steps = replay.steps(runId);
        } catch (IllegalStateException missing) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "TRACE_REPLAY_NOT_FOUND",
                    "no capture file for run: " + runId, false);
        }
        return new AgentTraceReplayResponseDTO(runId, steps);
    }

    private AgentTraceListItemResponseDTO toListItem(Map<String, Object> row) {
        return new AgentTraceListItemResponseDTO(
                text(row.get("traceId")), text(row.get("runId")), text(row.get("sessionId")),
                text(row.get("userId")), text(row.get("name")), text(row.get("status")),
                text(row.get("error")),
                row.get("startMs") instanceof Number start ? Instant.ofEpochMilli(start.longValue()) : null,
                row.get("durationMs") instanceof Number duration ? duration.longValue() : null,
                row.get("spanCount") instanceof Number count ? count.longValue() : null);
    }

    private AgentTraceSpanResponseDTO toSpan(Map<String, Object> row) {
        return new AgentTraceSpanResponseDTO(
                text(row.get("spanId")), text(row.get("parentSpanId")), text(row.get("name")),
                text(row.get("type")), text(row.get("status")), text(row.get("error")),
                number(row.get("startMs"), 0), row.get("endMs") instanceof Number end ? end.longValue() : null,
                row.get("durationMs") instanceof Number duration ? duration.longValue() : null,
                readMap(row.get("attributesJson")), readList(row.get("eventsJson")), readMap(row.get("metricsJson")));
    }

    private Map<String, Object> readMap(Object raw) {
        if (!(raw instanceof String json) || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() { });
        } catch (Exception exception) {
            return Map.of();
        }
    }

    private List<Map<String, Object>> readList(Object raw) {
        if (!(raw instanceof String json) || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() { });
        } catch (Exception exception) {
            return List.of();
        }
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static long number(Object value, long fallback) {
        return value instanceof Number number ? number.longValue() : fallback;
    }
}
