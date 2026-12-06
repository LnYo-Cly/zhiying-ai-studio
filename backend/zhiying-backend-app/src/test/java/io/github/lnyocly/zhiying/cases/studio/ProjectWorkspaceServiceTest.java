package io.github.lnyocly.zhiying.cases.studio;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceSaveRequestDTO;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ProjectWorkspaceServiceTest {

    private static final String PROJECT_ID = "prj_workspace";

    private final ObjectMapper json = new ObjectMapper();
    private final InMemoryProjects projects = new InMemoryProjects();
    private final InMemoryWorkspaces workspaces = new InMemoryWorkspaces();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private ProjectWorkspaceCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        projects.insert(new ProjectEntity(PROJECT_ID, currentUser.userId, "项目", null, "active", null, Instant.now(), Instant.now()));
        service = new ProjectWorkspaceCaseImpl(workspaces, new ProjectAccessGuard(projects, currentUser), currentUser, json);
    }

    @Test
    void savesAndReadsVersionedOwnedWorkspace() {
        ProjectWorkspaceResponseDTO saved = service.save(PROJECT_ID, request(PROJECT_ID, 0, "第一版"));
        ProjectWorkspaceResponseDTO restored = service.get(PROJECT_ID);

        assertEquals("workspace-document.v1", saved.schemaVersion());
        assertEquals(1, saved.revision());
        assertEquals(1, restored.revision());
        assertEquals("第一版", restored.workflow().path("title").asText());
    }

    @Test
    void rejectsStaleRevisionWithoutOverwritingDocument() {
        service.save(PROJECT_ID, request(PROJECT_ID, 0, "第一版"));
        ProjectWorkspaceResponseDTO updated = service.save(PROJECT_ID, request(PROJECT_ID, 1, "第二版"));

        ApiProblem conflict = assertThrows(ApiProblem.class, () -> service.save(PROJECT_ID, request(PROJECT_ID, 1, "过期版")));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("workspace_conflict", conflict.code());
        assertEquals(2, updated.revision());
        assertEquals("第二版", service.get(PROJECT_ID).workflow().path("title").asText());
    }

    @Test
    void replayingIdenticalContentWithStaleRevisionReturnsCurrentSnapshot() {
        service.save(PROJECT_ID, request(PROJECT_ID, 0, "第一版"));
        ProjectWorkspaceResponseDTO latest = service.save(PROJECT_ID, request(PROJECT_ID, 1, "第二版"));

        ProjectWorkspaceResponseDTO replay = service.save(PROJECT_ID, request(PROJECT_ID, 1, "第二版"));

        assertEquals(2, replay.revision());
        assertEquals(latest.workflow(), replay.workflow());
        assertEquals("第二版", service.get(PROJECT_ID).workflow().path("title").asText());
    }

    @Test
    void replayIgnoresVolatileUpdatedAtTimestamps() {
        service.save(PROJECT_ID, requestWithTimestamp(PROJECT_ID, 0, "同一版", "2026-07-01T10:00:00Z"));

        ProjectWorkspaceResponseDTO replay = service.save(
                PROJECT_ID, requestWithTimestamp(PROJECT_ID, 0, "同一版", "2026-07-01T11:30:00Z"));

        assertEquals(1, replay.revision());
        assertEquals("同一版", replay.workflow().path("title").asText());
    }

    @Test
    void differentContentWithStaleRevisionStillConflicts() {
        service.save(PROJECT_ID, request(PROJECT_ID, 0, "第一版"));

        ApiProblem conflict = assertThrows(ApiProblem.class,
                () -> service.save(PROJECT_ID, request(PROJECT_ID, 0, "另一版")));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("workspace_conflict", conflict.code());
    }

    @Test
    void turnsOnlyDuplicateInsertRacesIntoWorkspaceConflicts() {
        workspaces.failNextInsert(new DuplicateKeyException("duplicate workspace"));

        ApiProblem conflict = assertThrows(ApiProblem.class, () -> service.save(PROJECT_ID, request(PROJECT_ID, 0, "竞争写入")));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("workspace_conflict", conflict.code());
    }

    @Test
    void concurrentInitialInsertWithSameContentReplaysCommittedSnapshot() {
        workspaces.raceInitialInsertWithSameDoc = true;

        ProjectWorkspaceResponseDTO replayed = service.save(PROJECT_ID, request(PROJECT_ID, 0, "首次并发保存"));

        assertEquals(1, replayed.revision());
        assertEquals("首次并发保存", replayed.workflow().path("title").asText());
    }

    @Test
    void doesNotMaskStorageFailuresAsWorkspaceConflicts() {
        workspaces.failNextInsert(new IllegalStateException("database unavailable"));

        IllegalStateException failure = assertThrows(IllegalStateException.class, () -> service.save(PROJECT_ID, request(PROJECT_ID, 0, "存储故障")));

        assertEquals("database unavailable", failure.getMessage());
    }

    @Test
    void rejectsForeignProjectAndMismatchedDocumentProject() {
        projects.insert(new ProjectEntity("prj_other", "usr_other", "他人的项目", null, "active", null, Instant.now(), Instant.now()));

        ApiProblem foreign = assertThrows(ApiProblem.class, () -> service.save("prj_other", request("prj_other", 0, "无权")));
        ApiProblem mismatch = assertThrows(ApiProblem.class, () -> service.save(PROJECT_ID, request("prj_other", 0, "错误项目")));

        assertEquals("project_not_found", foreign.code());
        assertEquals("invalid_request", mismatch.code());
    }

    @Test
    void rejectsNestedSchemaVersionsThatAreNotJsonIntegers() {
        ProjectWorkspaceSaveRequestDTO malformed = new ProjectWorkspaceSaveRequestDTO(
                "workspace-document.v1",
                0,
                json("{\"schemaVersion\":\"1\",\"projectId\":\"" + PROJECT_ID + "\",\"nodes\":[],\"edges\":[]}"),
                json("{\"schemaVersion\":1,\"projectId\":\"" + PROJECT_ID + "\",\"entries\":[]}")
        );

        ApiProblem invalid = assertThrows(ApiProblem.class, () -> service.save(PROJECT_ID, malformed));

        assertEquals(HttpStatus.BAD_REQUEST, invalid.status());
        assertEquals("invalid_request", invalid.code());
    }

    private ProjectWorkspaceSaveRequestDTO request(String documentProjectId, long expectedRevision, String title) {
        return new ProjectWorkspaceSaveRequestDTO(
                "workspace-document.v1",
                expectedRevision,
                json("{\"schemaVersion\":1,\"projectId\":\"" + documentProjectId + "\",\"title\":\"" + title + "\",\"nodes\":[],\"edges\":[]}"),
                json("{\"schemaVersion\":1,\"projectId\":\"" + documentProjectId + "\",\"entries\":[]}")
        );
    }

    private ProjectWorkspaceSaveRequestDTO requestWithTimestamp(String documentProjectId, long expectedRevision,
                                                                String title, String updatedAt) {
        return new ProjectWorkspaceSaveRequestDTO(
                "workspace-document.v1",
                expectedRevision,
                json("{\"schemaVersion\":1,\"projectId\":\"" + documentProjectId + "\",\"title\":\"" + title
                        + "\",\"updatedAt\":\"" + updatedAt + "\",\"nodes\":[],\"edges\":[]}"),
                json("{\"schemaVersion\":1,\"projectId\":\"" + documentProjectId + "\",\"entries\":[]}")
        );
    }

    private JsonNode json(String value) {
        try {
            return json.readTree(value);
        } catch (Exception exception) {
            throw new IllegalArgumentException(exception);
        }
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private static class InMemoryProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> projects = new ConcurrentHashMap<>();

        @Override
        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return projects.values().stream().filter(project -> ownerUserId.equals(project.getOwnerUserId())).toList();
        }

        @Override
        public ProjectEntity findOwned(String id, String ownerUserId) {
            ProjectEntity project = projects.get(id);
            return project != null && project.getDeletedAt() == null && ownerUserId.equals(project.getOwnerUserId()) ? project : null;
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }

        @Override
        public int insert(ProjectEntity project) {
            projects.put(project.getId(), project);
            return 1;
        }

        @Override
        public int updateOwned(ProjectEntity project) {
            projects.put(project.getId(), project);
            return 1;
        }

        @Override
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            ProjectEntity project = findOwned(id, ownerUserId);
            if (project == null) return 0;
            project.setDeletedAt(deletedAt);
            project.setUpdatedAt(updatedAt);
            return 1;
        }
    }

    private static class InMemoryWorkspaces implements ProjectWorkspaceRepository {
        private final Map<String, ProjectWorkspaceEntity> values = new ConcurrentHashMap<>();
        private RuntimeException nextInsertFailure;
        private boolean raceInitialInsertWithSameDoc;

        void failNextInsert(RuntimeException exception) {
            nextInsertFailure = exception;
        }

        @Override
        public ProjectWorkspaceEntity find(String projectId) {
            return values.get(projectId);
        }

        @Override
        public int insert(ProjectWorkspaceEntity workspace) {
            if (nextInsertFailure != null) {
                RuntimeException failure = nextInsertFailure;
                nextInsertFailure = null;
                throw failure;
            }
            if (raceInitialInsertWithSameDoc) {
                raceInitialInsertWithSameDoc = false;
                values.put(workspace.getProjectId(), workspace);
                return 0;
            }
            if (values.putIfAbsent(workspace.getProjectId(), workspace) != null) {
                return 0;
            }
            return 1;
        }

        @Override
        public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor findLastEditor(String projectId) {
            return null;
        }

        public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot findSnapshot(String projectId) {
            return null;
        }

        public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) {
            return 1;
        }

        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) {
            ProjectWorkspaceEntity current = values.get(projectId);
            if (current == null || current.getRevision() != expectedRevision) return 0;
            values.put(projectId, new ProjectWorkspaceEntity(projectId, documentJson, expectedRevision + 1, updatedAt));
            return 1;
        }
    }
}
