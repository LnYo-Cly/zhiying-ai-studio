package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.api.studio.dto.CreateProjectRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.UpdateProjectRequestDTO;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectServiceTest {

    private final InMemoryProjects projects = new InMemoryProjects();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private ProjectCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.userId = "usr_owner";
        service = new ProjectCaseImpl(projects, currentUser, new ProjectAccessGuard(projects, currentUser));
    }

    @Test
    void createsProjectForCurrentUser() {
        ProjectResponseDTO response = service.create(new CreateProjectRequestDTO("  雨夜天台短剧  ", "  第 1 集资产沉淀  "));

        ProjectEntity stored = projects.findOwned(response.projectId(), "usr_owner");
        assertEquals("project.v1", response.schemaVersion());
        assertTrue(response.projectId().startsWith("prj_"));
        assertEquals("雨夜天台短剧", response.title());
        assertEquals("第 1 集资产沉淀", response.description());
        assertEquals("active", response.status());
        assertNotNull(stored);
        assertEquals("usr_owner", stored.getOwnerUserId());
    }

    @Test
    void listsOnlyCurrentUsersVisibleProjects() {
        ProjectResponseDTO mine = service.create(new CreateProjectRequestDTO("我的项目", null));
        projects.insert(new ProjectEntity("prj_other", "usr_other", "别人的项目", null, "active", null, Instant.now(), Instant.now()));

        assertEquals(List.of(mine.projectId()), service.list().projects().stream().map(ProjectResponseDTO::projectId).toList());
    }

    @Test
    void rejectsReadingOtherUsersProjectAsNotFound() {
        projects.insert(new ProjectEntity("prj_other", "usr_other", "别人的项目", null, "active", null, Instant.now(), Instant.now()));

        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.get("prj_other"));

        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("project_not_found", problem.code());
    }

    @Test
    void updatesOwnedProjectFields() {
        ProjectResponseDTO created = service.create(new CreateProjectRequestDTO("旧标题", "旧描述"));

        ProjectResponseDTO updated = service.update(created.projectId(), new UpdateProjectRequestDTO("新标题", "", "archived"));

        assertEquals("新标题", updated.title());
        assertNull(updated.description());
        assertEquals("archived", updated.status());
    }

    @Test
    void rejectsUnsupportedStatus() {
        ProjectResponseDTO created = service.create(new CreateProjectRequestDTO("项目", null));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.update(created.projectId(), new UpdateProjectRequestDTO(null, null, "shared")));

        assertEquals(HttpStatus.BAD_REQUEST, problem.status());
        assertEquals("invalid_request", problem.code());
    }

    @Test
    void softDeletesOwnedProject() {
        ProjectResponseDTO created = service.create(new CreateProjectRequestDTO("待删除", null));

        service.delete(created.projectId());

        assertEquals(0, service.list().projects().size());
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.get(created.projectId()));
        assertEquals("project_not_found", problem.code());
    }

    @Test
    void rejectsBlankTitle() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.create(new CreateProjectRequestDTO("  ", null)));

        assertEquals(HttpStatus.BAD_REQUEST, problem.status());
        assertEquals("invalid_request", problem.code());
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private static class InMemoryProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> byId = new HashMap<>();

        @Override
        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return byId.values().stream()
                    .filter(project -> ownerUserId.equals(project.getOwnerUserId()))
                    .filter(project -> project.getDeletedAt() == null)
                    .sorted(Comparator.comparing(ProjectEntity::getUpdatedAt).reversed())
                    .toList();
        }

        @Override
        public ProjectEntity findOwned(String id, String ownerUserId) {
            ProjectEntity project = byId.get(id);
            if (project == null || project.getDeletedAt() != null || !ownerUserId.equals(project.getOwnerUserId())) {
                return null;
            }
            return project;
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }

        @Override
        public int insert(ProjectEntity project) {
            byId.put(project.getId(), project);
            return 1;
        }

        @Override
        public int updateOwned(ProjectEntity project) {
            ProjectEntity stored = findOwned(project.getId(), project.getOwnerUserId());
            if (stored == null) {
                return 0;
            }
            byId.put(project.getId(), project);
            return 1;
        }

        @Override
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            ProjectEntity project = findOwned(id, ownerUserId);
            if (project == null) {
                return 0;
            }
            project.setDeletedAt(deletedAt);
            project.setUpdatedAt(updatedAt);
            return 1;
        }
    }
}
