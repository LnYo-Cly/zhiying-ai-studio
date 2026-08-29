package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** 画布评论（P2）：异步留言，锚定节点或坐标。viewer 可读可评（评论是轻协作），解决标记任何人可做。 */
@Service
public class CanvasCommentCase {

    private final CanvasCommentRepository comments;
    private final ProjectAccessGuard accessGuard;
    private final CurrentUserPort currentUser;

    public CanvasCommentCase(CanvasCommentRepository comments, ProjectAccessGuard accessGuard,
                             CurrentUserPort currentUser) {
        this.comments = comments;
        this.accessGuard = accessGuard;
        this.currentUser = currentUser;
    }

    public List<CanvasCommentRepository.Item> list(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        return comments.listByProject(projectId);
    }

    public CanvasCommentRepository.Item add(String projectId, String nodeId, double canvasX, double canvasY, String body) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        String text = body == null ? "" : body.trim();
        if (text.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "评论内容不能为空", false);
        }
        if (text.length() > 1000) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "评论不能超过 1000 字", false);
        }
        comments.insert("cmt_" + UUID.randomUUID(), projectId, currentUser.userId(),
                nodeId == null || nodeId.isBlank() ? null : nodeId, canvasX, canvasY, text);
        // 回读最省：列表按时间倒序取首条
        return comments.listByProject(projectId).get(0);
    }

    public void resolve(String projectId, String commentId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        if (comments.markResolved(projectId, commentId, Instant.now()) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "comment_not_found", "评论不存在或已解决", false);
        }
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
