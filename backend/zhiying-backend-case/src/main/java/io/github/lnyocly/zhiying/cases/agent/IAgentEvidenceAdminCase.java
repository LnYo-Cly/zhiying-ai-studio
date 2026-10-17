package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentEvidencePageResponseDTO;

/**
 * Admin audit surface over durable harness evidence (P3 gap 7): task review
 * evidence plus its provenance is the long-task audit trail; the in-memory
 * request log is not.
 */
public interface IAgentEvidenceAdminCase {

    /** Newest-first evidence page; blank taskId/kind mean "all". */
    AgentEvidencePageResponseDTO list(String taskId, String kind, int page, int pageSize);
}
