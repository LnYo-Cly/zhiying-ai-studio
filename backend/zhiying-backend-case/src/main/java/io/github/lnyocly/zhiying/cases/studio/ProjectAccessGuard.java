package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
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

    private static int rank(String role) {
        return switch (role) {
            case ProjectRepository.ROLE_OWNER -> RANK_OWNER;
            case ProjectRepository.ROLE_EDITOR -> RANK_EDITOR;
            default -> RANK_VIEWER;
        };
    }
}
