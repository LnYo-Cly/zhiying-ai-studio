package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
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
    public GenerationTaskAdminPageResponseDTO list(
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(defaultValue = "0") int offset,
            @RequestParam(required = false) String projectId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String origin) {
        return service.listAdmin(projectId, status, origin, limit, offset);
    }

    /** 死信集合：重试耗尽的 FAILED 行，attempts/category/reason 随快照暴露。 */
    @GetMapping("/dead-letters")
    public List<GenerationTaskResponseDTO> deadLetters(@RequestParam(defaultValue = "50") int limit) {
        return service.listDeadLetters(limit);
    }

    /** 显式管理员重放：原行不可变，新任务走完整创建+计费路径；新旧 id 一并落审计。 */
    @PostMapping("/{taskId}/replay")
    public GenerationTaskResponseDTO replay(@PathVariable String taskId) {
        GenerationCreation creation = service.replayAsAdmin(taskId);
        auditLogCase.record(identityCase.currentUserId(), "admin.generation_task.replay",
                creation.task().taskId(), "ok",
                Map.of("originalTaskId", taskId, "reused", creation.reused()));
        return creation.task();
    }

    @PostMapping("/{taskId}/cancel")
    public Map<String, Object> cancel(@PathVariable String taskId) {
        service.cancelAsAdmin(taskId);
        auditLogCase.record(identityCase.currentUserId(), "admin.generation_task.cancel", taskId, "ok");
        return Map.of("ok", true);
    }
}
