package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** Admin view over generation_task. Auth on /api/v1/admin/**. */
@RestController
@RequestMapping("/api/v1/admin/generation-tasks")
@RequiredArgsConstructor
public class GenerationTaskAdminController {

    private final IGenerationTaskCase service;
    private final IAuditLogCase auditLogCase;
    private final IIdentityCase identityCase;

    @GetMapping
    public List<GenerationTaskResponseDTO> list(@RequestParam(defaultValue = "50") int limit) {
        return service.listRecent(limit);
    }

    @PostMapping("/{taskId}/cancel")
    public Map<String, Object> cancel(@PathVariable String taskId) {
        service.cancelAsAdmin(taskId);
        auditLogCase.record(identityCase.currentUserId(), "admin.generation_task.cancel", taskId, "ok");
        return Map.of("ok", true);
    }
}
