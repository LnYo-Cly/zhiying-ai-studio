package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** 协作 P0：角色矩阵——viewer/editor/owner × 读/写，404（不可见）与 403（权限不足）的边界。 */
class ProjectAccessGuardTest {

    private static final String PROJECT = "prj_1";

    private final Map<String, String> roles = new HashMap<>();
    private final ProjectAccessGuard guard = new ProjectAccessGuard(
            new FakeProjects(roles), (CurrentUserPort) () -> "usr_a");

    @Test
    void ownerPassesEveryTier() {
        roles.put("usr_a", ProjectRepository.ROLE_OWNER);
        assertEquals(ProjectRepository.ROLE_OWNER, guard.requireAccess(PROJECT, ProjectRepository.ROLE_VIEWER));
        assertEquals(ProjectRepository.ROLE_OWNER, guard.requireAccess(PROJECT, ProjectRepository.ROLE_EDITOR));
        assertEquals(ProjectRepository.ROLE_OWNER, guard.requireAccess(PROJECT, ProjectRepository.ROLE_OWNER));
    }

    @Test
    void editorPassesReadAndWriteButNotOwner() {
        roles.put("usr_a", ProjectRepository.ROLE_EDITOR);
        assertEquals(ProjectRepository.ROLE_EDITOR, guard.requireAccess(PROJECT, ProjectRepository.ROLE_VIEWER));
        assertEquals(ProjectRepository.ROLE_EDITOR, guard.requireAccess(PROJECT, ProjectRepository.ROLE_EDITOR));
        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> guard.requireAccess(PROJECT, ProjectRepository.ROLE_OWNER));
        assertEquals(HttpStatus.FORBIDDEN.value(), denied.status().value());
        assertEquals("project_forbidden", denied.code());
    }

    @Test
    void viewerPassesReadOnlyAndGetsForbiddenOnWrite() {
        roles.put("usr_a", ProjectRepository.ROLE_VIEWER);
        assertEquals(ProjectRepository.ROLE_VIEWER, guard.requireAccess(PROJECT, ProjectRepository.ROLE_VIEWER));
        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> guard.requireAccess(PROJECT, ProjectRepository.ROLE_EDITOR));
        assertEquals(HttpStatus.FORBIDDEN.value(), denied.status().value());
    }

    @Test
    void nonMemberGetsNotFoundNotForbidden() {
        roles.remove("usr_a");
        ApiProblem missing = assertThrows(ApiProblem.class,
                () -> guard.requireAccess(PROJECT, ProjectRepository.ROLE_VIEWER));
        assertEquals(HttpStatus.NOT_FOUND.value(), missing.status().value());
        assertEquals("project_not_found", missing.code());
    }

    private static final class FakeProjects implements ProjectRepository {
        private final Map<String, String> roles;

        FakeProjects(Map<String, String> roles) {
            this.roles = roles;
        }

        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }

        public int insert(ProjectEntity project) { return 1; }

        public int updateOwned(ProjectEntity project) { return 1; }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }

        public String findRole(String projectId, String userId) {
            return PROJECT.equals(projectId) ? roles.get(userId) : null;
        }
    }
}
