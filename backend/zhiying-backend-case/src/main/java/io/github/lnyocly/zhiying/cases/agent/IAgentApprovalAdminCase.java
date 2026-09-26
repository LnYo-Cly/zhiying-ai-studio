package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;

/**
 * Admin query surface for terminal APPROVAL-wait resolutions
 * (agent_approval_resolution). RBAC is enforced on /api/v1/admin/**.
 */
public interface IAgentApprovalAdminCase {

    /**
     * Resolution history, newest first. {@code runId} matches either the parked
     * run or the resume run minted by the delivery; {@code verdict} filters on
     * approved|rejected|timeout|cancelled.
     */
    AgentApprovalResolutionPageResponseDTO listResolutions(String userId, String sessionId,
                                                         String runId, String verdict,
                                                         int page, int pageSize);
}
