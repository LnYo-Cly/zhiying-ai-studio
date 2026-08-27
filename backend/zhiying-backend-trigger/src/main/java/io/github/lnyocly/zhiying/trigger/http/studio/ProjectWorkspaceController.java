package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.IProjectWorkspaceCase;
import io.github.lnyocly.zhiying.api.studio.dto.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/projects/{projectId}/workspace")
public class ProjectWorkspaceController {

    private final IProjectWorkspaceCase workspaces;

    public ProjectWorkspaceController(IProjectWorkspaceCase workspaces) {
        this.workspaces = workspaces;
    }

    @GetMapping
    public ProjectWorkspaceResponseDTO get(@PathVariable String projectId) {
        return workspaces.get(projectId);
    }

    @GetMapping("/revision")
    public WorkspaceRevisionResponseDTO revision(@PathVariable String projectId) {
        return workspaces.revision(projectId);
    }

    @PutMapping
    public ProjectWorkspaceResponseDTO save(
            @PathVariable String projectId,
            @Valid @RequestBody ProjectWorkspaceSaveRequestDTO request
    ) {
        return workspaces.save(projectId, request);
    }
}
