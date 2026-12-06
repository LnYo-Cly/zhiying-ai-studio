package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectShareRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

/**
 * 项目分享链接（P2 收尾）：owner 开启 → token → 持链者兑换为 viewer 成员。
 * 兑换 = 自动化的成员邀请（幂等：已是成员直接成功）。
 */
@Service
public class ProjectShareCase {

    private final ProjectShareRepository shares;
    private final ProjectMemberRepository members;
    private final ProjectRepository projects;
    private final ProjectAccessGuard accessGuard;
    private final CurrentUserPort currentUser;
    private final SecureRandom random = new SecureRandom();

    public ProjectShareCase(ProjectShareRepository shares, ProjectMemberRepository members,
                            ProjectRepository projects, ProjectAccessGuard accessGuard,
                            CurrentUserPort currentUser) {
        this.shares = shares;
        this.members = members;
        this.projects = projects;
        this.accessGuard = accessGuard;
        this.currentUser = currentUser;
    }

    /** owner 开启/轮换分享，返回新 token。 */
    @Transactional
    public String enable(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        String token = HexFormat.of().formatHex(bytes);
        shares.updateShare(projectId, token, true);
        return token;
    }

    /** owner 关闭分享（token 作废，已兑换成员保留）。 */
    @Transactional
    public void disable(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        shares.updateShare(projectId, null, false);
    }

    public boolean enabled(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        return shares.isEnabled(projectId);
    }

    /** 持链者兑换：token 有效 → 当前用户成为 viewer 成员（并发与重复调用均幂等）。 */
    @Transactional
    public void redeem(String projectId, String token) {
        String stored = shares.tokenOf(projectId);
        if (stored == null || stored.isBlank() || token == null || token.isBlank()
                || !MessageDigest.isEqual(stored.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
            throw problem(HttpStatus.FORBIDDEN, "share_token_invalid", "分享链接无效或已关闭", false);
        }
        String userId = currentUser.userId();
        if (ProjectRepository.ROLE_OWNER.equals(projects.findRole(projectId, userId))) {
            return; // owner 兑换自己的链接：无操作
        }
        if (members.find(projectId, userId) != null) {
            return; // 已是成员（含更高角色）：不降级
        }
        try {
            members.insert(new ProjectMemberEntity(projectId, userId, ProjectRepository.ROLE_VIEWER, null), userId);
        } catch (DuplicateKeyException ignored) {
            // 并发重复兑换已落库，保持幂等成功
        }
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
