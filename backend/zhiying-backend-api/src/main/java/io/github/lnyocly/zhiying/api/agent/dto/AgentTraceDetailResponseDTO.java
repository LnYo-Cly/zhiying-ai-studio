package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

/** Trace detail: flat span list; the FE (or caller) assembles the tree from parentSpanId. */
public record AgentTraceDetailResponseDTO(
        String traceId,
        String runId,
        String sessionId,
        String userId,
        List<AgentTraceSpanResponseDTO> spans
) {
}
