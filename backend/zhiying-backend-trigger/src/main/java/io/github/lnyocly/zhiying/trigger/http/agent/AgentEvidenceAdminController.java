package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentEvidencePageResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IAgentEvidenceAdminCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin audit over durable harness evidence (P3 gap 7). Auth on /api/v1/admin/**.
 * Read-only: evidence is written by the task host at review/terminal boundaries.
 */
@RestController
@RequestMapping("/api/v1/admin/agent-evidence")
@RequiredArgsConstructor
public class AgentEvidenceAdminController {

    private final IAgentEvidenceAdminCase adminCase;

    @GetMapping
    public AgentEvidencePageResponseDTO list(
            @RequestParam(required = false) String taskId,
            @RequestParam(required = false) String kind,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return adminCase.list(taskId, kind, page, pageSize);
    }
}
