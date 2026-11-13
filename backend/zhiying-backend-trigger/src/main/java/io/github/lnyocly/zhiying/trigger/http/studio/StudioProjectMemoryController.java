package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemoryListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemorySettingsResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.UpdateProjectMemorySettingsRequestDTO;
import io.github.lnyocly.zhiying.cases.studio.IStudioProjectMemoryCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Y3-PR3 / G6：项目 Agent 记忆的隐私面（设计 §4.5）。
 *
 * <p>列表/检索、单条软删、清空、开关读写。权限全在 case 层（{@code ProjectAccessGuard}）；
 * 管理端不提供查看记忆正文的入口（§4.6）。
 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/agent-memories")
public class StudioProjectMemoryController {

    private final IStudioProjectMemoryCase memories;

    public StudioProjectMemoryController(IStudioProjectMemoryCase memories) {
        this.memories = memories;
    }

    @GetMapping
    public ProjectMemoryListResponseDTO list(@PathVariable String projectId,
                                             @RequestParam(required = false) String kind,
                                             @RequestParam(required = false) String q) {
        return memories.list(projectId, kind, q);
    }

    @DeleteMapping("/{memoryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String projectId, @PathVariable String memoryId) {
        memories.delete(projectId, memoryId);
    }

    @DeleteMapping
    public int clear(@PathVariable String projectId) {
        return memories.clear(projectId);
    }

    @GetMapping("/settings")
    public ProjectMemorySettingsResponseDTO settings(@PathVariable String projectId) {
        return memories.settings(projectId);
    }

    @PutMapping("/settings")
    public ProjectMemorySettingsResponseDTO updateSettings(
            @PathVariable String projectId,
            @RequestBody UpdateProjectMemorySettingsRequestDTO request) {
        return memories.updateSettings(projectId, request);
    }
}
