package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * One terminal APPROVAL-wait resolution (agent_approval_resolution row).
 * {@code runId} is the run that parked on the wait; {@code resumeRunId} is the
 * resume_approval continuation run minted by the delivery (null when cancelled
 * or when no parked run row existed).
 */
public record AgentApprovalResolutionItemResponseDTO(
        String waitId,
        String sessionId,
        String userId,
        String runId,
        String resumeRunId,
        String toolName,
        String callId,
        Map<String, Object> arguments,
        String verdict,
        String note,
        String taskId,
        Integer opsApplied,
        Integer opsSkipped,
        List<String> skippedKinds,
        String decidedBy,
        Instant waitCreatedAt,
        Instant resolvedAt
) {
}
