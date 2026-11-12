package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** 画布评论（P2）：viewer 可读可评可回复；指派/解决/重开对任一成员开放。 */
@Service
public class CanvasCommentCase {

    private final CanvasCommentRepository comments;
    private final ProjectMemberRepository members;
    private final ProjectAccessGuard accessGuard;
    private final CurrentUserPort currentUser;
    private final NotificationCaseImpl notifications;

    public CanvasCommentCase(CanvasCommentRepository comments, ProjectMemberRepository members,
                             ProjectAccessGuard accessGuard, CurrentUserPort currentUser,
                             NotificationCaseImpl notifications) {
        this.comments = comments;
        this.members = members;
        this.accessGuard = accessGuard;
        this.currentUser = currentUser;
        this.notifications = notifications;
    }

    public List<CanvasCommentRepository.Item> list(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        return comments.listByProject(projectId);
    }

    public CanvasCommentRepository.Item add(String projectId, double canvasX, double canvasY, String body,
                                            String parentId, String assigneeUserId, String nodeId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        String text = body == null ? "" : body.trim();
        if (text.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "评论内容不能为空");
        }
        if (text.length() > 1000) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "评论不能超过 1000 字");
        }
        String actor = currentUser.userId();
        CanvasCommentRepository.Item root = null;
        if (parentId != null && !parentId.isBlank()) {
            if (assigneeUserId != null && !assigneeUserId.isBlank()) {
                throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "回复不能指定指派人");
            }
            root = find(projectId, parentId);
            if (root == null || root.parentId() != null) {
                throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "只能回复根评论");
            }
        }
        String assignee = blankToNull(assigneeUserId);
        if (assignee != null) {
            requireMember(projectId, assignee);
        }
        String id = "cmt_" + UUID.randomUUID();
        String anchorNode = root == null ? blankToNull(nodeId) : root.nodeId();
        double x = root == null ? canvasX : root.canvasX();
        double y = root == null ? canvasY : root.canvasY();
        comments.insert(id, projectId, actor, anchorNode, x, y, text,
                root == null ? null : root.id(), assignee);
        CanvasCommentRepository.Item created = find(projectId, id);
        if (root == null) {
            if (assignee != null) {
                notify(projectId, actor, Set.of(assignee), "comment_assigned", "你被指派处理一条画布评论");
            }
        } else {
            Set<String> recipients = new LinkedHashSet<>();
            recipients.add(root.authorUserId());
            if (root.assigneeUserId() != null) {
                recipients.add(root.assigneeUserId());
            }
            notify(projectId, actor, recipients, "comment_replied", "你关注的画布评论有新回复");
        }
        return created;
    }

    public CanvasCommentRepository.Item assign(String projectId, String commentId, String assigneeUserId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        String assignee = blankToNull(assigneeUserId);
        if (assignee != null) {
            requireMember(projectId, assignee);
        }
        requireRoot(projectId, commentId);
        if (comments.updateAssignee(projectId, commentId, assignee) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "comment_not_found", "根评论不存在");
        }
        if (assignee != null) {
            notify(projectId, currentUser.userId(), Set.of(assignee), "comment_assigned",
                    "你被指派处理一条画布评论");
        }
        return find(projectId, commentId);
    }

    public void resolve(String projectId, String commentId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        CanvasCommentRepository.Item root = requireRoot(projectId, commentId);
        if (comments.markResolved(projectId, commentId, Instant.now(), currentUser.userId()) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "comment_not_found", "评论不存在或已解决");
        }
        notify(projectId, currentUser.userId(), Set.of(root.authorUserId()), "comment_resolved",
                "你的画布评论已被解决");
    }

    public void reopen(String projectId, String commentId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        requireRoot(projectId, commentId);
        if (comments.reopen(projectId, commentId) != 1) {
            throw problem(HttpStatus.NOT_FOUND, "comment_not_found", "评论不存在或未解决");
        }
    }

    private CanvasCommentRepository.Item find(String projectId, String commentId) {
        return comments.findById(projectId, commentId);
    }

    /** assign/resolve/reopen 共用：不存在 → comment_not_found，回复 → invalid_request。 */
    private CanvasCommentRepository.Item requireRoot(String projectId, String commentId) {
        CanvasCommentRepository.Item root = find(projectId, commentId);
        if (root == null) {
            throw problem(HttpStatus.NOT_FOUND, "comment_not_found", "评论不存在");
        }
        if (root.parentId() != null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "只能操作根评论");
        }
        return root;
    }

    private void requireMember(String projectId, String userId) {
        boolean eligible = members.listByProject(projectId).stream()
                .map(ProjectMemberEntity::getUserId)
                .anyMatch(userId::equals);
        if (!eligible) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "指派人必须是项目成员或 owner");
        }
    }

    private void notify(String projectId, String actor, Set<String> recipients, String type, String title) {
        recipients.stream()
                .filter(userId -> userId != null && !userId.equals(actor))
                .distinct()
                .forEach(userId -> notifications.trySend(userId, type, title, null, projectId));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
