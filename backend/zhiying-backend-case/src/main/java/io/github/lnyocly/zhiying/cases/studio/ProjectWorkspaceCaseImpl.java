package io.github.lnyocly.zhiying.cases.studio;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceSaveRequestDTO;
import io.github.lnyocly.zhiying.cases.studio.collab.JsonContent;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class ProjectWorkspaceCaseImpl implements IProjectWorkspaceCase {

    private static final String SCHEMA_VERSION = "workspace-document.v1";
    private static final int MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

    private final ProjectWorkspaceRepository workspaces;
    private final ProjectAccessGuard accessGuard;
    private final io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser;
    private final ObjectMapper objectMapper;

    public ProjectWorkspaceCaseImpl(
            ProjectWorkspaceRepository workspaces,
            ProjectAccessGuard accessGuard,
            io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser,
            ObjectMapper objectMapper
    ) {
        this.workspaces = workspaces;
        this.accessGuard = accessGuard;
        this.currentUser = currentUser;
        this.objectMapper = objectMapper;
    }

    public ProjectWorkspaceResponseDTO get(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        ProjectWorkspaceEntity workspace = workspaces.find(projectId);
        if (workspace == null) {
            throw problem(HttpStatus.NOT_FOUND, "workspace_not_found", "项目尚未保存工作区", false);
        }
        return toResponse(workspace);
    }

    @Override
    public io.github.lnyocly.zhiying.api.studio.dto.WorkspaceRevisionResponseDTO revision(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor editor =
                workspaces.findLastEditor(projectId);
        if (editor == null) {
            return new io.github.lnyocly.zhiying.api.studio.dto.WorkspaceRevisionResponseDTO(projectId, 0L, null, null);
        }
        return new io.github.lnyocly.zhiying.api.studio.dto.WorkspaceRevisionResponseDTO(
                projectId, editor.revision(), editor.updatedBy(), editor.updatedByName());
    }

    @Transactional
    public ProjectWorkspaceResponseDTO save(String projectId, ProjectWorkspaceSaveRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_EDITOR);
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "工作区内容不能为空", false);
        }
        ObjectNode document = validatedDocument(projectId, request);
        String documentJson = writeDocument(document);
        Instant now = Instant.now();
        ProjectWorkspaceEntity existing = workspaces.find(projectId);

        if (existing == null) {
            if (request.expectedRevision() != 0) {
                throw conflict();
            }
            try {
                ProjectWorkspaceEntity created = new ProjectWorkspaceEntity(projectId, documentJson, 1, now);
                created.setUpdatedBy(currentUser.userId());
                if (workspaces.insert(created) != 1) {
                    return replayedOrConflict(projectId, request);
                }
            } catch (DuplicateKeyException exception) {
                return replayedOrConflict(projectId, request);
            }
            return new ProjectWorkspaceResponseDTO(
                    SCHEMA_VERSION,
                    projectId,
                    1,
                    request.workflow(),
                    request.worldbook(),
                    now
            );
        }

        if (existing.getRevision() != request.expectedRevision()) {
            return replayedOrConflict(projectId, request);
        }
        if (workspaces.updateIfRevision(projectId, request.expectedRevision(), documentJson, now, currentUser.userId()) != 1) {
            return replayedOrConflict(projectId, request);
        }
        return new ProjectWorkspaceResponseDTO(
                SCHEMA_VERSION,
                projectId,
                request.expectedRevision() + 1,
                request.workflow(),
                request.worldbook(),
                now
        );
    }

    /**
     * B3 写入重放幂等：过期 revision 或 CAS 落败时重读当前行，若 workflow/worldbook
     * 剔除易变 updatedAt 后与本次请求深度相等，视为同一份内容的重放——返回当前快照，
     * 保留服务端 revision，不抛 409；内容不同才冲突。
     */
    private ProjectWorkspaceResponseDTO replayedOrConflict(String projectId, ProjectWorkspaceSaveRequestDTO request) {
        ProjectWorkspaceEntity current = workspaces.find(projectId);
        if (current != null && sameContent(current, request)) {
            return toResponse(current);
        }
        throw conflict();
    }

    private boolean sameContent(ProjectWorkspaceEntity current, ProjectWorkspaceSaveRequestDTO request) {
        try {
            JsonNode document = objectMapper.readTree(current.getDocumentJson());
            return JsonContent.equalsIgnoringTimestamps(document.path("workflow"), request.workflow())
                    && JsonContent.equalsIgnoringTimestamps(document.path("worldbook"), request.worldbook());
        } catch (Exception exception) {
            return false;
        }
    }

    private ObjectNode validatedDocument(String projectId, ProjectWorkspaceSaveRequestDTO request) {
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

    private ProjectWorkspaceResponseDTO toResponse(ProjectWorkspaceEntity workspace) {
        try {
            JsonNode document = objectMapper.readTree(workspace.getDocumentJson());
            if (!SCHEMA_VERSION.equals(document.path("schemaVersion").asText())
                    || !isProjectDocument(document.path("workflow"), workspace.getProjectId())
                    || !isProjectDocument(document.path("worldbook"), workspace.getProjectId())) {
                throw new IllegalArgumentException("invalid workspace document");
            }
            return new ProjectWorkspaceResponseDTO(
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
