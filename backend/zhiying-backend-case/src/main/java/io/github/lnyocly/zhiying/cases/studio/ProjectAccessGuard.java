package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 项目访问判定（协作 P0）：owner &gt; editor &gt; viewer。
 * 不可见（非成员）抛 404 保持「不存在或无权访问」语义；可见但角色不足抛 403，
 * 前端凭 {@code project_forbidden} 把 viewer 引导进只读模式。
 */
@Component
public class ProjectAccessGuard {

    /** 角色等级：owner > editor > viewer，仅用于比较，不落库。 */
    /** trigger 层不能依赖 domain 包，经这里透出角色常量供跨层调用方传参。 */
    public static final String ROLE_VIEWER = ProjectRepository.ROLE_VIEWER;
    public static final String ROLE_EDITOR = ProjectRepository.ROLE_EDITOR;

    private static final int RANK_VIEWER = 1;
    private static final int RANK_EDITOR = 2;
    private static final int RANK_OWNER = 3;

    private final ProjectRepository projects;
    private final CurrentUserPort currentUser;

    public ProjectAccessGuard(ProjectRepository projects, CurrentUserPort currentUser) {
        this.projects = projects;
        this.currentUser = currentUser;
    }

    /** 校验当前用户角色 ≥ minRole，通过返回实际角色。 */
    public String requireAccess(String projectId, String minRole) {
        String userId = currentUser.userId();
        String role = projects.findRole(projectId, userId);
        if (role == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问", false);
        }
        if (rank(role) < rank(minRole)) {
            String message = ProjectRepository.ROLE_VIEWER.equals(minRole)
                    ? "当前角色无权访问此项目"
                    : "当前角色为只读，无权执行此操作";
            throw new ApiProblem(HttpStatus.FORBIDDEN, "project_forbidden", message, false);
        }
        return role;
    }

    /** C3：当前用户能否批准 Agent 操作（owner 恒可，editor 依项目策略）。 */
    public void requireAgentApprovalAllowed(String projectId) {
        requireAgentApprovalAllowed(projectId, currentUser.userId());
    }

    /** C3：指定用户的 Agent 审批策略（审批人 = 会话属主，异步路径按 userId 判定）。 */
    public void requireAgentApprovalAllowed(String projectId, String userId) {
        enforce(projectId, userId, true);
    }

    /** C3：当前用户能否触发视频生成（owner 恒可，editor 依项目策略）。 */
    public void requireVideoGenerationAllowed(String projectId) {
        requireVideoGenerationAllowed(projectId, currentUser.userId());
    }

    /** C3：指定用户的视频生成策略。 */
    public void requireVideoGenerationAllowed(String projectId, String userId) {
        enforce(projectId, userId, false);
    }

    /**
     * C3：后台 worker/生成入口的宽松变体——项目没有成员关系（合成 project_agent、
     * 遗留夹具）按既有语义放行；一旦有真实角色就严格按策略判定。
     */
    public void requireVideoGenerationAllowedIfMember(String projectId, String userId) {
        if (projectId == null || projectId.isBlank() || userId == null) return;
        if (projects.findRole(projectId, userId) == null) return;
        requireVideoGenerationAllowed(projectId, userId);
    }

    private void enforce(String projectId, String userId, boolean approval) {
        String role = projects.findRole(projectId, userId);
        if (role == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问", false);
        }
        if (ProjectRepository.ROLE_VIEWER.equals(role)) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "project_forbidden", "当前角色为只读，无权执行此操作", false);
        }
        if (ProjectRepository.ROLE_OWNER.equals(role)) {
            return;
        }
        ProjectActionPolicy policy = projects.findActionPolicy(projectId);
        boolean denied = approval ? policy.deniesAgentApproval(role) : policy.deniesVideoGeneration(role);
        if (!denied) {
            return;
        }
        String message = approval
                ? "当前项目限制了协作者批准 Agent 操作，请联系项目所有者调整成员策略"
                : "当前项目限制了协作者触发视频生成，请联系项目所有者调整成员策略";
        throw new ApiProblem(HttpStatus.FORBIDDEN, "project_action_restricted", message, false);
    }

    private static int rank(String role) {
        return switch (role) {
            case ProjectRepository.ROLE_OWNER -> RANK_OWNER;
            case ProjectRepository.ROLE_EDITOR -> RANK_EDITOR;
            default -> RANK_VIEWER;
        };
    }
}
