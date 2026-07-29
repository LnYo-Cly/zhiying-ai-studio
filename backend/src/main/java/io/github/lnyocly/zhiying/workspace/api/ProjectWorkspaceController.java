package io.github.lnyocly.zhiying.workspace.api;

import io.github.lnyocly.zhiying.workspace.application.ProjectWorkspaceService;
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

    private final ProjectWorkspaceService workspaces;

    public ProjectWorkspaceController(ProjectWorkspaceService workspaces) {
        this.workspaces = workspaces;
    }

    @GetMapping
    public ProjectWorkspaceResponse get(@PathVariable String projectId) {
        return workspaces.get(projectId);
    }

    @PutMapping
    public ProjectWorkspaceResponse save(
            @PathVariable String projectId,
            @Valid @RequestBody ProjectWorkspaceSaveRequest request
    ) {
        return workspaces.save(projectId, request);
    }
}
