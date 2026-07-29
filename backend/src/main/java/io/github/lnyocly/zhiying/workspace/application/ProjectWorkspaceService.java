package io.github.lnyocly.zhiying.workspace.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.project.persistence.ProjectMapper;
import io.github.lnyocly.zhiying.workspace.api.ProjectWorkspaceResponse;
import io.github.lnyocly.zhiying.workspace.api.ProjectWorkspaceSaveRequest;
import io.github.lnyocly.zhiying.workspace.persistence.ProjectWorkspaceEntity;
import io.github.lnyocly.zhiying.workspace.persistence.ProjectWorkspaceMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class ProjectWorkspaceService {

    private static final String SCHEMA_VERSION = "workspace-document.v1";
    private static final int MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

    private final ProjectWorkspaceMapper workspaces;
    private final ProjectMapper projects;
    private final CurrentUserService currentUser;
    private final ObjectMapper objectMapper;

    public ProjectWorkspaceService(
            ProjectWorkspaceMapper workspaces,
            ProjectMapper projects,
            CurrentUserService currentUser,
            ObjectMapper objectMapper
    ) {
        this.workspaces = workspaces;
        this.projects = projects;
        this.currentUser = currentUser;
        this.objectMapper = objectMapper;
    }

    public ProjectWorkspaceResponse get(String projectId) {
        requireOwned(projectId);
        ProjectWorkspaceEntity workspace = workspaces.find(projectId);
        if (workspace == null) {
            throw problem(HttpStatus.NOT_FOUND, "workspace_not_found", "项目尚未保存工作区", false);
        }
        return toResponse(workspace);
    }

    @Transactional
    public ProjectWorkspaceResponse save(String projectId, ProjectWorkspaceSaveRequest request) {
        requireOwned(projectId);
        ObjectNode document = validatedDocument(projectId, request);
        String documentJson = writeDocument(document);
        Instant now = Instant.now();
        ProjectWorkspaceEntity existing = workspaces.find(projectId);

        if (existing == null) {
            if (request.expectedRevision() != 0) {
                throw conflict();
            }
            try {
                workspaces.insert(new ProjectWorkspaceEntity(projectId, documentJson, 1, now));
            } catch (DuplicateKeyException exception) {
                throw conflict();
            }
            return new ProjectWorkspaceResponse(
                    SCHEMA_VERSION,
                    projectId,
                    1,
                    request.workflow(),
                    request.worldbook(),
                    now
            );
        }

        if (existing.getRevision() != request.expectedRevision()
                || workspaces.updateIfRevision(projectId, request.expectedRevision(), documentJson, now) != 1) {
            throw conflict();
        }
        return new ProjectWorkspaceResponse(
                SCHEMA_VERSION,
                projectId,
                request.expectedRevision() + 1,
                request.workflow(),
                request.worldbook(),
                now
        );
    }

    private void requireOwned(String projectId) {
        if (projects.findOwned(projectId, currentUser.userId()) == null) {
            throw problem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问", false);
        }
    }

    private ObjectNode validatedDocument(String projectId, ProjectWorkspaceSaveRequest request) {
        if (!SCHEMA_VERSION.equals(request.schemaVersion())) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "不支持的工作区 schema", false);
        }
        validateProjectDocument(request.workflow(), "workflow", projectId);
        validateProjectDocument(request.worldbook(), "worldbook", projectId);

        ObjectNode document = objectMapper.createObjectNode();
        document.put("schemaVersion", SCHEMA_VERSION);
        document.set("workflow", request.workflow());
        document.set("worldbook", request.worldbook());
        return document;
    }

    private void validateProjectDocument(JsonNode value, String name, String projectId) {
        if (!isProjectDocument(value, projectId)) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", name + " 与项目或 schema 不匹配", false);
        }
    }

    private boolean isProjectDocument(JsonNode value, String projectId) {
        if (value == null || !value.isObject()) {
            return false;
        }
        JsonNode schemaVersion = value.path("schemaVersion");
        JsonNode documentProjectId = value.path("projectId");
        return schemaVersion.isInt()
                && schemaVersion.intValue() == 1
                && documentProjectId.isTextual()
                && projectId.equals(documentProjectId.textValue());
    }

    private String writeDocument(ObjectNode document) {
        try {
            byte[] bytes = objectMapper.writeValueAsBytes(document);
            if (bytes.length > MAX_DOCUMENT_BYTES) {
                throw problem(HttpStatus.PAYLOAD_TOO_LARGE, "workspace_too_large", "工作区文档超过 2 MiB", false);
            }
            return new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "工作区无法序列化", false);
        }
    }

    private ProjectWorkspaceResponse toResponse(ProjectWorkspaceEntity workspace) {
        try {
            JsonNode document = objectMapper.readTree(workspace.getDocumentJson());
            if (!SCHEMA_VERSION.equals(document.path("schemaVersion").asText())
                    || !isProjectDocument(document.path("workflow"), workspace.getProjectId())
                    || !isProjectDocument(document.path("worldbook"), workspace.getProjectId())) {
                throw new IllegalArgumentException("invalid workspace document");
            }
            return new ProjectWorkspaceResponse(
                    SCHEMA_VERSION,
                    workspace.getProjectId(),
                    workspace.getRevision(),
                    document.path("workflow"),
                    document.path("worldbook"),
                    workspace.getUpdatedAt()
            );
        } catch (Exception exception) {
            throw problem(HttpStatus.INTERNAL_SERVER_ERROR, "workspace_corrupt", "项目工作区数据损坏", false);
        }
    }

    private ApiProblem conflict() {
        return problem(HttpStatus.CONFLICT, "workspace_conflict", "工作区已在其他页面更新，请先重新加载", true);
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
