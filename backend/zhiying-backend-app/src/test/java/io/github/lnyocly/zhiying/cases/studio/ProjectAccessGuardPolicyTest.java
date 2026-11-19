package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * C3：项目级高成本动作策略矩阵——owner 恒放行、viewer 沿用 project_forbidden、
 * editor 依开关得到 project_action_restricted、非成员仍是 project_not_found。
 */
class ProjectAccessGuardPolicyTest {

    private static final String PROJECT = "prj_1";

    private final Map<String, String> roles = new HashMap<>();
    private ProjectActionPolicy policy = ProjectActionPolicy.ALLOW_ALL;
    private String actingUser = "usr_a";

    private final ProjectAccessGuard guard = new ProjectAccessGuard(new FakeProjects(roles), () -> actingUser);

    @Test
    void ownerApprovesAndGeneratesEvenWhenEditorPolicyIsClosed() {
        roles.put("usr_a", ProjectRepository.ROLE_OWNER);
        policy = new ProjectActionPolicy(false, false);

        assertDoesNotThrow(() -> guard.requireAgentApprovalAllowed(PROJECT));
        assertDoesNotThrow(() -> guard.requireVideoGenerationAllowed(PROJECT));
    }

    @Test
    void editorIsRestrictedWhenOwnerTurnsApprovalOff() {
        roles.put("usr_a", ProjectRepository.ROLE_EDITOR);
        policy = new ProjectActionPolicy(false, true);

        ApiProblem denied = assertThrows(ApiProblem.class, () -> guard.requireAgentApprovalAllowed(PROJECT));

        assertEquals(HttpStatus.FORBIDDEN.value(), denied.status().value());
        assertEquals("project_action_restricted", denied.code());
        assertTrue(denied.getMessage().contains("批准 Agent 操作"), denied.getMessage());
        // 视频开关仍开着：另一类动作不受牵连。
        assertDoesNotThrow(() -> guard.requireVideoGenerationAllowed(PROJECT));
    }

    @Test
    void editorIsRestrictedWhenOwnerTurnsVideoOffButKeepsApproval() {
        roles.put("usr_a", ProjectRepository.ROLE_EDITOR);
        policy = new ProjectActionPolicy(true, false);

        ApiProblem denied = assertThrows(ApiProblem.class, () -> guard.requireVideoGenerationAllowed(PROJECT));

        assertEquals("project_action_restricted", denied.code());
        assertTrue(denied.getMessage().contains("视频生成"), denied.getMessage());
        assertDoesNotThrow(() -> guard.requireAgentApprovalAllowed(PROJECT));
    }

    @Test
    void editorKeepsBothActionsUnderDefaultPolicy() {
        roles.put("usr_a", ProjectRepository.ROLE_EDITOR);

        assertDoesNotThrow(() -> guard.requireAgentApprovalAllowed(PROJECT));
        assertDoesNotThrow(() -> guard.requireVideoGenerationAllowed(PROJECT));
    }

    @Test
    void viewerStaysOnTheExistingForbiddenCodeNotThePolicyCode() {
        roles.put("usr_a", ProjectRepository.ROLE_VIEWER);

        ApiProblem approval = assertThrows(ApiProblem.class, () -> guard.requireAgentApprovalAllowed(PROJECT));
        ApiProblem video = assertThrows(ApiProblem.class, () -> guard.requireVideoGenerationAllowed(PROJECT));

        assertEquals("project_forbidden", approval.code());
        assertEquals("project_forbidden", video.code());
    }

    @Test
    void nonMemberGetsNotFound() {
        ApiProblem missing = assertThrows(ApiProblem.class,
                () -> guard.requireVideoGenerationAllowed(PROJECT));

        assertEquals(HttpStatus.NOT_FOUND.value(), missing.status().value());
        assertEquals("project_not_found", missing.code());
    }

    @Test
    void explicitUserIdIsJudgedInsteadOfTheActingUser() {
        roles.put("usr_a", ProjectRepository.ROLE_OWNER);
        roles.put("usr_editor", ProjectRepository.ROLE_EDITOR);
        policy = new ProjectActionPolicy(false, true);

        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> guard.requireAgentApprovalAllowed(PROJECT, "usr_editor"));

        assertEquals("project_action_restricted", denied.code());
        assertDoesNotThrow(() -> guard.requireAgentApprovalAllowed(PROJECT, "usr_a"));
    }

    @Test
    void asyncVariantOnlyEnforcesWhenTheProjectHasARole() {
        policy = new ProjectActionPolicy(true, false);

        assertDoesNotThrow(() -> guard.requireVideoGenerationAllowedIfMember("project_agent", "usr_a"),
                "合成的 project_agent 没有角色关系，沿用既有语义放行");
        assertDoesNotThrow(() -> guard.requireVideoGenerationAllowedIfMember(null, "usr_a"));

        roles.put("usr_a", ProjectRepository.ROLE_EDITOR);
        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> guard.requireVideoGenerationAllowedIfMember(PROJECT, "usr_a"));
        assertEquals("project_action_restricted", denied.code());

        roles.put("usr_a", ProjectRepository.ROLE_VIEWER);
        ApiProblem viewerDenied = assertThrows(ApiProblem.class,
                () -> guard.requireVideoGenerationAllowedIfMember(PROJECT, "usr_a"));
        assertEquals("project_forbidden", viewerDenied.code());
    }

    private final class FakeProjects implements ProjectRepository {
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
        public ProjectActionPolicy findActionPolicy(String projectId) {
            return PROJECT.equals(projectId) ? policy : ProjectActionPolicy.ALLOW_ALL;
        }
    }
}
