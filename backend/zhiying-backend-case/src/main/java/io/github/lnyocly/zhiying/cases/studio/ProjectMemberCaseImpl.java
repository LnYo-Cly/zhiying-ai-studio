package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.AddProjectMemberRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectActionPolicyDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectMemberListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectActionPolicyRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectMemberRoleRequestDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

/**
 * 协作 P0：成员管理（owner 专属写操作；成员列表对 viewer 可见）。
 * 邀请形态 = 按已注册账号邮箱直接添加（邮件邀请令牌后置）。
 */
@Service
public class ProjectMemberCaseImpl implements IProjectMemberCase {

    private final ProjectMemberRepository members;
    private final ProjectRepository projects;
    private final UserRepository users;
    private final ProjectAccessGuard accessGuard;
    private final io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser;
    private final io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl notifications;

    public ProjectMemberCaseImpl(ProjectMemberRepository members, ProjectRepository projects,
                                 UserRepository users, ProjectAccessGuard accessGuard,
                                 io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser) {
        this(members, projects, users, accessGuard, currentUser, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public ProjectMemberCaseImpl(ProjectMemberRepository members, ProjectRepository projects,
                                 UserRepository users, ProjectAccessGuard accessGuard,
                                 io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser,
                                 io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl notifications) {
        this.members = members;
        this.projects = projects;
        this.users = users;
        this.accessGuard = accessGuard;
        this.currentUser = currentUser;
        this.notifications = notifications;
    }

    public ProjectMemberListResponseDTO list(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        List<Item> items = members.listByProject(projectId).stream()
                .map(this::toItem)
                .toList();
        return new ProjectMemberListResponseDTO(ProjectMemberListResponseDTO.SCHEMA, projectId, items,
                toDTO(projects.findActionPolicy(projectId)));
    }

    @Transactional
    public ProjectActionPolicyDTO updatePolicy(String projectId, UpdateProjectActionPolicyRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        ProjectActionPolicy current = projects.findActionPolicy(projectId);
        ProjectActionPolicy next = new ProjectActionPolicy(
                request == null || request.editorCanApproveAgent() == null
                        ? current.editorCanApproveAgent() : request.editorCanApproveAgent(),
                request == null || request.editorCanGenerateVideo() == null
                        ? current.editorCanGenerateVideo() : request.editorCanGenerateVideo());
        projects.updateActionPolicy(projectId, next);
        return toDTO(next);
    }

    @Transactional
    public Item add(String projectId, AddProjectMemberRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "成员信息不能为空", false);
        }
        String email = normalizedEmail(request.email());
        String role = supportedRole(request.role());
        UserEntity user = users.findByEmailNormalized(email.toLowerCase(Locale.ROOT));
        if (user == null) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "member_user_not_found",
                    "该邮箱尚未注册，请对方先注册账号", false);
        }
        if (isOwner(projectId, user.getId())) {
            throw problem(HttpStatus.CONFLICT, "member_already_owner", "项目所有者无需添加为成员", false);
        }
        ProjectMemberEntity existing = members.find(projectId, user.getId());
        if (existing != null) {
            // 幂等：重复邀请等价于改角色
            members.updateRole(projectId, user.getId(), role);
            existing.setRole(role);
            return toItem(existing);
        }
        ProjectMemberEntity member = new ProjectMemberEntity(projectId, user.getId(), role, null);
        if (members.insert(member, currentUser.userId()) == 0) {
            // 并发重复邀请（on conflict do nothing）：回退为幂等更新角色，不重复发通知
            members.updateRole(projectId, user.getId(), role);
            return toItem(members.find(projectId, user.getId()));
        }
        if (notifications != null) notifications.trySend(user.getId(), "member_added", "你已被邀请加入协作项目",
                String.format("角色：%s。打开项目即可与团队共同编辑画布。", "editor".equals(role) ? "可编辑" : "只读"), projectId);
        return toItem(members.find(projectId, user.getId()));
    }

    @Transactional
    public Item updateRole(String projectId, String userId, UpdateProjectMemberRoleRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "成员角色不能为空", false);
        }
        String role = supportedRole(request.role());
        if (isOwner(projectId, userId)) {
            throw problem(HttpStatus.CONFLICT, "member_already_owner", "项目所有者角色不可修改", false);
        }
        if (members.updateRole(projectId, userId, role) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "member_not_found", "成员不存在", false);
        }
        return toItem(members.find(projectId, userId));
    }

    @Transactional
    public void remove(String projectId, String userId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        if (isOwner(projectId, userId)) {
            throw problem(HttpStatus.CONFLICT, "member_already_owner", "项目所有者不可移除", false);
        }
        if (members.delete(projectId, userId) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "member_not_found", "成员不存在", false);
        }
        if (notifications != null) notifications.trySend(userId, "member_removed", "你已从一个协作项目中移除", null, projectId);
    }

    private boolean isOwner(String projectId, String userId) {
        return ProjectRepository.ROLE_OWNER.equals(projects.findRole(projectId, userId));
    }

    private Item toItem(ProjectMemberEntity member) {
        return new Item(member.getUserId(), member.getUserEmail(), member.getUserDisplayName(),
                member.getRole(), member.getCreatedAt());
    }

    private static ProjectActionPolicyDTO toDTO(ProjectActionPolicy policy) {
        return new ProjectActionPolicyDTO(policy.editorCanApproveAgent(), policy.editorCanGenerateVideo());
    }

    private String normalizedEmail(String email) {
        String value = email == null ? "" : email.trim();
        if (value.isBlank() || !value.contains("@")) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "成员邮箱格式不正确", false);
        }
        return value;
    }

    private String supportedRole(String role) {
        String value = role == null ? "" : role.trim().toLowerCase(Locale.ROOT);
        if (ProjectRepository.ROLE_EDITOR.equals(value) || ProjectRepository.ROLE_VIEWER.equals(value)) {
            return value;
        }
        throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "成员角色仅支持 editor 或 viewer", false);
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
