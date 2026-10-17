package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalPageResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IAgentApprovalAdminCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin approval surface: OPEN queue across users (P2) and terminal resolution
 * history. RBAC is enforced by {@code SaTokenSecurityConfig} on
 * {@code /api/v1/admin/**} (admin/staff only).
 */
@RestController
@RequestMapping("/api/v1/admin/agent-approvals")
public class AgentApprovalAdminController {

    private final IAgentApprovalAdminCase approvalAdmin;

    public AgentApprovalAdminController(IAgentApprovalAdminCase approvalAdmin) {
        this.approvalAdmin = approvalAdmin;
    }

    @GetMapping("/pending")
    public AgentPendingApprovalPageResponseDTO pending(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize
    ) {
        return approvalAdmin.listPending(page, pageSize);
    }

    @GetMapping("/resolutions")
    public AgentApprovalResolutionPageResponseDTO resolutions(
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String sessionId,
            @RequestParam(required = false) String runId,
            @RequestParam(required = false) String verdict,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize
    ) {
        return approvalAdmin.listResolutions(userId, sessionId, runId, verdict, page, pageSize);
    }
}
