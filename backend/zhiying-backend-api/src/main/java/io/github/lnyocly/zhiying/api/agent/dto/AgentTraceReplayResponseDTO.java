package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;
import java.util.Map;

/** Read-only replay of one run's captured node I/O; model outputs are captured values. */
public record AgentTraceReplayResponseDTO(
        String runId,
        List<Map<String, Object>> steps
) {
}
