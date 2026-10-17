package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

/**
 * Admin audit page over durable harness evidence (P3 gap 7): the long-task audit
 * trail instead of the in-memory request log.
 */
public record AgentEvidencePageResponseDTO(
        List<AgentEvidenceItemDTO> items,
        long total,
        int page,
        int size
) {
    public record AgentEvidenceItemDTO(
            String evidenceId,
            String taskId,
            String executionId,
            String kind,
            String summary,
            String actorKind,
            String actorId,
            long createdAtEpochMs
    ) {
    }
}
