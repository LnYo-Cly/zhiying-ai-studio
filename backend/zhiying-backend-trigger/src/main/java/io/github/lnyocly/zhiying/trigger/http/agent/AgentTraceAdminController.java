package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceDetailResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTracePageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceReplayResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTraceSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IAgentTraceAdminCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

/**
 * Admin agent-trace API (contract §11.2). RBAC is enforced by {@code SaTokenSecurityConfig}
 * on {@code /api/v1/admin/**} (admin/staff only).
 */
@RestController
@RequestMapping("/api/v1/admin/agent-traces")
public class AgentTraceAdminController {

    private final IAgentTraceAdminCase traceAdmin;

    public AgentTraceAdminController(IAgentTraceAdminCase traceAdmin) {
        this.traceAdmin = traceAdmin;
    }

    @GetMapping
    public AgentTracePageResponseDTO list(
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String sessionId,
            @RequestParam(required = false) String runId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false, defaultValue = "false") boolean errorOnly,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize
    ) {
        return traceAdmin.list(userId, sessionId, runId, status, errorOnly, from, to, page, pageSize);
    }

    @GetMapping("/summary")
    public AgentTraceSummaryResponseDTO summary(
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to
    ) {
        return traceAdmin.summary(from, to);
    }

    @GetMapping("/{traceId}")
    public AgentTraceDetailResponseDTO detail(@PathVariable String traceId) {
        return traceAdmin.detail(traceId);
    }

    @PostMapping("/{runId}/replay")
    public AgentTraceReplayResponseDTO replay(@PathVariable String runId) {
        return traceAdmin.replay(runId);
    }
}
