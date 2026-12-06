package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectShareRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectShareCaseTest {

    private static final String PROJECT = "prj_share";
    private static final String OWNER = "usr_owner";
    private static final String GUEST = "usr_guest";

    private final FakeShares shares = new FakeShares();
    private final FakeMembers members = new FakeMembers();
    private final FakeProjects projects = new FakeProjects();
    private String actor = OWNER;
    private final ProjectShareCase service = new ProjectShareCase(
            shares, members, projects, new ProjectAccessGuard(projects, () -> actor), () -> actor);

    private ProjectShareCaseTest() {
        projects.ownerById.put(PROJECT, OWNER);
    }

    @Test
    void enableRedeemAndDisableLifecycleWorksAndRejectsBadOrBlankTokens() {
        String token = service.enable(PROJECT);
        assertNotNull(token);
        assertTrue(service.enabled(PROJECT));

        actor = GUEST;
        for (String bad : new String[]{null, "", "   ", "wrong-token"}) {
            ApiProblem problem = assertThrows(ApiProblem.class, () -> service.redeem(PROJECT, bad));
            assertEquals(HttpStatus.FORBIDDEN, problem.status());
            assertEquals("share_token_invalid", problem.code());
        }

        service.redeem(PROJECT, token);
        assertEquals(ProjectRepository.ROLE_VIEWER, members.find(PROJECT, GUEST).getRole());

        // 已有 editor 成员兑换分享链接不得被降级为 viewer
        members.updateRole(PROJECT, GUEST, ProjectRepository.ROLE_EDITOR);
        service.redeem(PROJECT, token);
        assertEquals(ProjectRepository.ROLE_EDITOR, members.find(PROJECT, GUEST).getRole());

        actor = OWNER;
        service.redeem(PROJECT, token); // owner 无操作
        assertEquals(1, members.rows.size());

        service.disable(PROJECT);
        assertFalse(service.enabled(PROJECT));
        actor = "usr_another";
        assertThrows(ApiProblem.class, () -> service.redeem(PROJECT, token));
    }

    @Test
    void concurrentDuplicateRedeemIsIdempotent() {
        String token = service.enable(PROJECT);
        actor = GUEST;
        members.throwDuplicateOnNextInsert = true;

        service.redeem(PROJECT, token);
        assertEquals(0, members.rows.size()); // DuplicateKeyException 被吞并视为并发幂等成功
    }

    private static final class FakeShares implements ProjectShareRepository {
        private final Map<String, String> tokens = new HashMap<>();
        private final Map<String, Boolean> enabled = new HashMap<>();

        public void updateShare(String projectId, String token, boolean isEnabled) {
            enabled.put(projectId, isEnabled);
            if (token == null) tokens.remove(projectId);
            else tokens.put(projectId, token);
        }

        public boolean isEnabled(String projectId) {
            return Boolean.TRUE.equals(enabled.get(projectId));
        }

        public String tokenOf(String projectId) {
            return isEnabled(projectId) ? tokens.get(projectId) : null;
        }
    }

    private static final class FakeProjects implements ProjectRepository {
        private final Map<String, String> ownerById = new HashMap<>();
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }
        public int insert(ProjectEntity project) { return 1; }
        public int updateOwned(ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
        public String findRole(String projectId, String userId) {
            return userId.equals(ownerById.get(projectId)) ? ROLE_OWNER : null;
        }
    }

    private static final class FakeMembers implements ProjectMemberRepository {
        private final List<ProjectMemberEntity> rows = new ArrayList<>();
        private boolean throwDuplicateOnNextInsert;

        public List<ProjectMemberEntity> listByProject(String projectId) { return List.copyOf(rows); }
        public ProjectMemberEntity find(String projectId, String userId) {
            return rows.stream().filter(r -> projectId.equals(r.getProjectId()) && userId.equals(r.getUserId()))
                    .findFirst().orElse(null);
        }
        public int insert(ProjectMemberEntity member, String invitedBy) {
            if (throwDuplicateOnNextInsert) {
                throwDuplicateOnNextInsert = false;
                throw new DuplicateKeyException("duplicate member");
            }
            if (find(member.getProjectId(), member.getUserId()) != null) return 0;
            rows.add(member);
            return 1;
        }
        public int updateRole(String projectId, String userId, String role) {
            ProjectMemberEntity existing = find(projectId, userId);
            if (existing == null) return 0;
            existing.setRole(role);
            return 1;
        }
        public int delete(String projectId, String userId) { return 0; }
    }
}
