package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.IProjectCase;
import io.github.lnyocly.zhiying.api.studio.dto.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/projects")
public class ProjectController {

    private final IProjectCase projectService;

    public ProjectController(IProjectCase projectService) {
        this.projectService = projectService;
    }

    @GetMapping
    public ProjectListResponseDTO list() {
        return projectService.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectResponseDTO create(@Valid @RequestBody CreateProjectRequestDTO request) {
        return projectService.create(request);
    }

    @GetMapping("/{projectId}")
    public ProjectResponseDTO get(@PathVariable String projectId) {
        return projectService.get(projectId);
    }

    @PatchMapping("/{projectId}")
    public ProjectResponseDTO update(@PathVariable String projectId, @Valid @RequestBody UpdateProjectRequestDTO request) {
        return projectService.update(projectId, request);
    }

    @DeleteMapping("/{projectId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String projectId) {
        projectService.delete(projectId);
    }
}
