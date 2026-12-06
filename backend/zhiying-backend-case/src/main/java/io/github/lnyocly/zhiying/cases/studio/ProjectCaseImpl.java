package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.CreateProjectRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.UpdateProjectRequestDTO;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class ProjectCaseImpl implements IProjectCase {

    private static final String PROJECT_SCHEMA = "project.v1";
    private static final String PROJECT_LIST_SCHEMA = "project-list.v1";

    private final ProjectRepository projects;
    private final CurrentUserPort currentUser;
    private final ProjectAccessGuard accessGuard;

    public ProjectCaseImpl(ProjectRepository projects, CurrentUserPort currentUser, ProjectAccessGuard accessGuard) {
        this.projects = projects;
        this.currentUser = currentUser;
        this.accessGuard = accessGuard;
    }

    public ProjectListResponseDTO list() {
        List<ProjectResponseDTO> items = projects.listByOwner(currentUser.userId()).stream()
                .map(this::toResponse)
                .toList();
        return new ProjectListResponseDTO(PROJECT_LIST_SCHEMA, items);
    }

    @Transactional
    public ProjectResponseDTO create(CreateProjectRequestDTO request) {
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "项目标题不能为空");
        }
        Instant now = Instant.now();
        ProjectEntity project = new ProjectEntity(
                "prj_" + UUID.randomUUID(),
                currentUser.userId(),
                requiredTitle(request.title()),
                optionalDescription(request.description()),
                "active",
                null,
                now,
                now
        );
        projects.insert(project);
        return toResponse(project);
    }

    public ProjectResponseDTO get(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        return toResponse(requireOwned(projectId));
    }

    @Transactional
    public ProjectResponseDTO update(String projectId, UpdateProjectRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "更新内容不能为空");
        }
        ProjectEntity project = requireOwned(projectId);
        Instant now = Instant.now();
        project.setTitle(request.title() == null ? project.getTitle() : requiredTitle(request.title()));
        project.setDescription(request.description() == null ? project.getDescription() : optionalDescription(request.description()));
        project.setStatus(request.status() == null ? project.getStatus() : supportedStatus(request.status()));
        project.setUpdatedAt(now);
        if (projects.updateOwned(project) != 1) {
            throw notFound();
        }
        return toResponse(project);
    }

    @Transactional
    public void delete(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        Instant now = Instant.now();
        if (projects.softDeleteOwned(projectId, currentUser.userId(), now, now) != 1) {
            throw notFound();
        }
    }

    private ProjectEntity requireOwned(String projectId) {
        ProjectEntity project = projects.findOwned(projectId, currentUser.userId());
        if (project == null) {
            throw notFound();
        }
        return project;
    }

    private ProjectResponseDTO toResponse(ProjectEntity project) {
        return new ProjectResponseDTO(
                PROJECT_SCHEMA,
                project.getId(),
                project.getTitle(),
                project.getDescription(),
                project.getStatus(),
                project.getCreatedAt(),
                project.getUpdatedAt()
        );
    }

    private String requiredTitle(String title) {
        String value = title == null ? "" : title.trim();
        if (value.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "项目标题不能为空");
        }
        if (value.length() > 120) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "项目标题不能超过 120 个字符");
        }
        return value;
    }

    private String optionalDescription(String description) {
        if (description == null) {
            return null;
        }
        String value = description.trim();
        if (value.length() > 1000) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "项目描述不能超过 1000 个字符");
        }
        return value.isBlank() ? null : value;
    }

    private String supportedStatus(String status) {
        String value = status == null ? "" : status.trim();
        if ("active".equals(value) || "archived".equals(value)) {
            return value;
        }
        throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "项目状态仅支持 active 或 archived");
    }

    private ApiProblem notFound() {
        return problem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问");
    }

    private ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
