package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.AddProjectMemberRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectMemberListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectActionPolicyRequestDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.junit.jupiter.api.Test;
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

/** 协作 P0：成员管理——owner 专属写、邀请幂等、owner 行不可改。 */
class ProjectMemberCaseTest {

    private static final String PROJECT = "prj_1";
    private static final String OWNER = "usr_owner";
    private static final String TEAMMATE_EMAIL = "mate@zhiying.local";

    private final FakeProjects projects = new FakeProjects();
    private final FakeMembers members = new FakeMembers();
    private final Map<String, UserEntity> users = new HashMap<>();
    private String actingUser = OWNER;

    private final ProjectMemberCaseImpl service = new ProjectMemberCaseImpl(
            members, projects,
            new io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository() {
                public UserEntity findByEmailNormalized(String emailNormalized) { return users.get(emailNormalized); }
                public UserEntity findById(String id) { return null; }
                public String findRoleById(String id) { return "user"; }
                public java.util.List<String> listActiveIds() { return java.util.List.of(); }
                public java.util.List<UserEntity> findAll() { return java.util.List.of(); }
                public int insert(UserEntity user) { return 1; }
                public int updateStatus(String id, String status, Instant updatedAt) { return 1; }
                public int updateRole(String id, String role, Instant updatedAt) { return 1; }
            },
            new ProjectAccessGuard(projects, () -> actingUser),
            () -> actingUser);

    private ProjectMemberCaseTest() {
        projects.insert(new ProjectEntity(PROJECT, OWNER, "项目", null, "active", null, Instant.now(), Instant.now()));
        users.put(TEAMMATE_EMAIL, new UserEntity("usr_mate", TEAMMATE_EMAIL, TEAMMATE_EMAIL, "队友", "active", "user",
                Instant.now(), Instant.now()));
    }

    @Test
    void addByOwnerThenListContainsOwnerAndMember() {
        Item added = service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "editor"));
        assertEquals("usr_mate", added.userId());
        assertEquals("editor", added.role());

        ProjectMemberListResponseDTO list = service.list(PROJECT);
        assertEquals(2, list.members().size());
        assertEquals("owner", list.members().get(0).role());
    }

    @Test
    void reInviteSameUserIsIdempotentRoleUpdate() {
        service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "editor"));
        Item again = service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "viewer"));
        assertEquals("viewer", again.role());
        assertEquals(1, members.rows.size());
    }

    @Test
    void concurrentDuplicateInviteFallsBackToRoleUpdate() {
        members.raceInsertOnce = true;
        Item added = service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "editor"));
        assertEquals("usr_mate", added.userId());
        assertEquals("editor", added.role());
        assertEquals(1, members.rows.size());
    }

    @Test
    void editorCannotManageMembers() {
        actingUser = "usr_mate";
        projects.roles.put("usr_mate", ProjectRepository.ROLE_EDITOR);
        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "viewer")));
        assertEquals(HttpStatus.FORBIDDEN.value(), denied.status().value());
    }

    @Test
    void ownerRowCannotBeModifiedOrRemoved() {
        ApiProblem roleDenied = assertThrows(ApiProblem.class,
                () -> service.updateRole(PROJECT, OWNER,
                        new io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectMemberRoleRequestDTO("viewer")));
        assertEquals(HttpStatus.CONFLICT.value(), roleDenied.status().value());
        ApiProblem removeDenied = assertThrows(ApiProblem.class, () -> service.remove(PROJECT, OWNER));
        assertEquals(HttpStatus.CONFLICT.value(), removeDenied.status().value());
    }

    @Test
    void unknownEmailIsRejectedWithGuidance() {
        ApiProblem missing = assertThrows(ApiProblem.class,
                () -> service.add(PROJECT, new AddProjectMemberRequestDTO("nobody@zhiying.local", "viewer")));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY.value(), missing.status().value());
        assertEquals("member_user_not_found", missing.code());
    }

    @Test
    void removeDeletesMembershipRow() {
        service.add(PROJECT, new AddProjectMemberRequestDTO(TEAMMATE_EMAIL, "viewer"));
        service.remove(PROJECT, "usr_mate");
        assertNotNull(members);
        assertEquals(0, members.rows.size());
    }

    // ---- C3：项目级高成本动作策略 ----

    @Test
    void listCarriesDefaultAllowAllPolicyWithinTheSameRequest() {
        ProjectMemberListResponseDTO list = service.list(PROJECT);

        assertTrue(list.policy().editorCanApproveAgent());
        assertTrue(list.policy().editorCanGenerateVideo());
    }

    @Test
    void ownerPatchUpdatesOnlyTheProvidedFields() {
        service.updatePolicy(PROJECT, new UpdateProjectActionPolicyRequestDTO(null, false));

        ProjectMemberListResponseDTO list = service.list(PROJECT);
        assertTrue(list.policy().editorCanApproveAgent(), "缺省字段保持当前值");
        assertFalse(list.policy().editorCanGenerateVideo());
    }

    @Test
    void editorCannotChangePolicy() {
        actingUser = "usr_mate";
        projects.roles.put("usr_mate", ProjectRepository.ROLE_EDITOR);

        ApiProblem denied = assertThrows(ApiProblem.class, () -> service.updatePolicy(PROJECT,
                new UpdateProjectActionPolicyRequestDTO(false, false)));

        assertEquals(HttpStatus.FORBIDDEN.value(), denied.status().value());
        assertEquals("project_forbidden", denied.code());
    }

    private static final class FakeProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> byId = new HashMap<>();
        private final Map<String, String> roles = new HashMap<>();
        private ProjectActionPolicy policy = ProjectActionPolicy.ALLOW_ALL;

        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

        public ProjectEntity findOwned(String id, String ownerUserId) {
            ProjectEntity project = byId.get(id);
            return project != null && ownerUserId.equals(project.getOwnerUserId()) ? project : null;
        }

        public int insert(ProjectEntity project) {
            byId.put(project.getId(), project);
            return 1;
        }

        public int updateOwned(ProjectEntity project) { return 1; }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }

        public String findRole(String projectId, String userId) {
            ProjectEntity project = byId.get(projectId);
            if (project != null && project.getOwnerUserId().equals(userId)) {
                return ROLE_OWNER;
            }
            return roles.get(userId);
        }

        public ProjectActionPolicy findActionPolicy(String projectId) { return policy; }

        public int updateActionPolicy(String projectId, ProjectActionPolicy next) {
            policy = next;
            return 1;
        }
    }

    private static final class FakeMembers implements ProjectMemberRepository {
        private final List<ProjectMemberEntity> rows = new ArrayList<>();
        private boolean raceInsertOnce;

        public List<ProjectMemberEntity> listByProject(String projectId) {
            List<ProjectMemberEntity> all = new ArrayList<>();
            all.add(new ProjectMemberEntity(projectId, OWNER, ProjectRepository.ROLE_OWNER, Instant.now()));
            all.addAll(rows);
            return all;
        }

        public ProjectMemberEntity find(String projectId, String userId) {
            return rows.stream().filter(row -> userId.equals(row.getUserId())).findFirst().orElse(null);
        }

        public int insert(ProjectMemberEntity member, String invitedBy) {
            if (raceInsertOnce) {
                raceInsertOnce = false;
                rows.add(new ProjectMemberEntity(member.getProjectId(), member.getUserId(), ProjectRepository.ROLE_VIEWER, Instant.now()));
                return 0;
            }
            rows.add(member);
            return 1;
        }

        public int updateRole(String projectId, String userId, String role) {
            ProjectMemberEntity row = find(projectId, userId);
            if (row == null) {
                return 0;
            }
            row.setRole(role);
            return 1;
        }

        public int delete(String projectId, String userId) {
            return rows.removeIf(row -> userId.equals(row.getUserId())) ? 1 : 0;
        }
    }
}
