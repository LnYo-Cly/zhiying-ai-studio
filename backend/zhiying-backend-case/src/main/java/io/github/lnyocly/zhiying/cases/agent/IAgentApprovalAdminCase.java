package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalPageResponseDTO;

/**
 * Admin query surface for approval waits: OPEN queue across users (P2) and
 * terminal resolution history. RBAC is enforced on /api/v1/admin/**.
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

    /**
     * Cross-user OPEN approval queue (oldest first): runs parked as
     * {@code waiting_approval} with their waitId/toolName so an operator can see
     * what is blocked and route it to the owner (the decision itself stays on the
     * owner's side by design).
     */
    AgentPendingApprovalPageResponseDTO listPending(int page, int pageSize);
}
