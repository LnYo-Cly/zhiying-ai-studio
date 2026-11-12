package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 评论审阅闭环：父评论、指派成员、通知收件人、解决/重开。 */
class CanvasCommentCaseTest {

    private static final String PROJECT = "prj_1";
    private static final String AUTHOR = "usr_author";
    private static final String ASSIGNEE = "usr_assignee";
    private static final String ACTOR = "usr_actor";

    private final FakeProjects projects = new FakeProjects();
    private final FakeMembers members = new FakeMembers();
    private final FakeComments comments = new FakeComments();
    private final FakeNotifications notifications = new FakeNotifications();
    private String actingUser = ACTOR;
    private final ProjectAccessGuard accessGuard = new ProjectAccessGuard(projects, () -> actingUser);
    private final CanvasCommentCase service = new CanvasCommentCase(comments, members, accessGuard,
            () -> actingUser, notifications);

    private CanvasCommentCaseTest() {
        projects.roles.put(AUTHOR, ProjectRepository.ROLE_VIEWER);
        projects.roles.put(ASSIGNEE, ProjectRepository.ROLE_OWNER);
        projects.roles.put(ACTOR, ProjectRepository.ROLE_EDITOR);
        projects.byId.put(PROJECT, new ProjectEntity(PROJECT, ASSIGNEE, "项目", null, "active", null,
                Instant.now(), Instant.now()));
    }

    @Test
    void replyOnlyAcceptsRootCommentInheritsAnchorAndNotifiesRootAudience() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "这里光线太暗");
        actingUser = ACTOR;

        CanvasCommentRepository.Item reply = service.add(PROJECT, 999, 888, "已补光", root.id(), null, "node_other");

        assertEquals(root.id(), reply.parentId());
        assertEquals(root.nodeId(), reply.nodeId());
        assertEquals(root.canvasX(), reply.canvasX());
        assertEquals(root.canvasY(), reply.canvasY());
        assertEquals(List.of("usr_author:comment_replied", "usr_assignee:comment_replied"),
                notifications.calls);
    }

    @Test
    void replyToReplyIsRejected() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, null, "根");
        CanvasCommentRepository.Item reply = comments.add(replyRow("cmt_reply", root));
        actingUser = ACTOR;

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.add(PROJECT, 0, 0, "二层", reply.id(), null, null));

        assertEquals(HttpStatus.BAD_REQUEST.value(), problem.status().value());
        assertEquals("invalid_request", problem.code());
    }

    @Test
    void assigneeMustBeProjectMemberOrOwnerAndRepliesCannotBeAssigned() {
        actingUser = ACTOR;
        ApiProblem outsider = assertThrows(ApiProblem.class,
                () -> service.add(PROJECT, 0, 0, "根", null, "usr_stranger", null));
        assertEquals(HttpStatus.BAD_REQUEST.value(), outsider.status().value());

        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, null, "根");
        ApiProblem replyAssigned = assertThrows(ApiProblem.class,
                () -> service.add(PROJECT, 0, 0, "回复", root.id(), ASSIGNEE, null));
        assertEquals(HttpStatus.BAD_REQUEST.value(), replyAssigned.status().value());

        CanvasCommentRepository.Item created = service.add(PROJECT, 10, 20, "请修", null, ASSIGNEE, null);
        assertEquals(ASSIGNEE, created.assigneeUserId());
        assertEquals("usr_assignee:comment_assigned", notifications.calls.get(0));
    }

    @Test
    void assignmentNotificationSkipsActorHimself() {
        actingUser = ASSIGNEE;

        service.add(PROJECT, 0, 0, "自己领任务", null, ASSIGNEE, null);

        assertTrue(notifications.calls.isEmpty());
    }

    @Test
    void replyNotificationDeduplicatesAndSkipsActor() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "根");
        actingUser = AUTHOR;

        service.add(PROJECT, 0, 0, "作者自己回复", root.id(), null, null);

        assertEquals(List.of("usr_assignee:comment_replied"), notifications.calls);
    }

    @Test
    void resolveRecordsActorNotifiesAuthorAndReopenClearsBoth() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "根");
        actingUser = ACTOR;

        service.resolve(PROJECT, root.id());

        assertEquals(ACTOR, comments.byId(root.id()).resolvedByUserId());
        assertEquals(List.of("usr_author:comment_resolved"), notifications.calls);
        notifications.calls.clear();

        service.reopen(PROJECT, root.id());

        assertNull(comments.byId(root.id()).resolvedAt());
        assertNull(comments.byId(root.id()).resolvedByUserId());
        assertTrue(notifications.calls.isEmpty());
    }

    @Test
    void resolveNotificationSkipsActorAndResolveRejectsReply() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "根");
        CanvasCommentRepository.Item reply = comments.add(replyRow("cmt_reply", root));
        actingUser = AUTHOR;

        service.resolve(PROJECT, root.id());
        assertTrue(notifications.calls.isEmpty());
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.resolve(PROJECT, reply.id()));
        assertEquals(HttpStatus.BAD_REQUEST.value(), problem.status().value());
    }

    @Test
    void assignAndReopenOnlyApplyToRootAndAssignmentCanBeCleared() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "根");
        CanvasCommentRepository.Item reply = comments.add(replyRow("cmt_reply", root));
        actingUser = ACTOR;

        service.assign(PROJECT, root.id(), null);
        assertNull(comments.byId(root.id()).assigneeUserId());
        assertTrue(notifications.calls.isEmpty());
        assertFalse(comments.byId(reply.id()).parentId() == null);
    }

    @Test
    void resolveReopenAndAssignUseConsistentErrorCodesForNonRootAndMissingComments() {
        CanvasCommentRepository.Item root = root("cmt_root", AUTHOR, ASSIGNEE, "根");
        CanvasCommentRepository.Item reply = comments.add(replyRow("cmt_reply", root));
        actingUser = ACTOR;
        String missing = "cmt_missing";

        for (String operation : List.of("assign", "resolve", "reopen")) {
            ApiProblem nonRoot = callExpectingProblem(operation, reply.id());
            assertEquals(HttpStatus.BAD_REQUEST.value(), nonRoot.status().value(),
                    operation + " 对非根评论应返回 400");
            assertEquals("invalid_request", nonRoot.code(),
                    operation + " 对非根评论应使用 invalid_request");

            ApiProblem absent = callExpectingProblem(operation, missing);
            assertEquals(HttpStatus.NOT_FOUND.value(), absent.status().value(),
                    operation + " 对不存在的评论应返回 404");
            assertEquals("comment_not_found", absent.code(),
                    operation + " 对不存在的评论应使用 comment_not_found");
        }
    }

    private ApiProblem callExpectingProblem(String operation, String commentId) {
        return assertThrows(ApiProblem.class, () -> {
            switch (operation) {
                case "assign" -> service.assign(PROJECT, commentId, null);
                case "resolve" -> service.resolve(PROJECT, commentId);
                case "reopen" -> service.reopen(PROJECT, commentId);
                default -> throw new IllegalArgumentException(operation);
            }
        });
    }

    private CanvasCommentRepository.Item root(String id, String author, String assignee, String body) {
        return comments.add(new CanvasCommentRepository.Item(id, PROJECT, author, "作者", null, null,
                10.0, 20.0, body, null, null, assignee, "指派人", null, Instant.now()));
    }

    private CanvasCommentRepository.Item replyRow(String id, CanvasCommentRepository.Item root) {
        return new CanvasCommentRepository.Item(id, PROJECT, ACTOR, "处理人", root.id(), root.nodeId(),
                root.canvasX(), root.canvasY(), "回复", null, null, null, null, null, Instant.now());
    }

    private static final class FakeProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> byId = new HashMap<>();
        private final Map<String, String> roles = new HashMap<>();

        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

        public ProjectEntity findOwned(String id, String ownerUserId) { return byId.get(id); }

        public int insert(ProjectEntity project) { byId.put(project.getId(), project); return 1; }

        public int updateOwned(ProjectEntity project) { return 1; }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }

        public String findRole(String projectId, String userId) { return roles.get(userId); }
    }

    private static final class FakeMembers implements ProjectMemberRepository {
        public List<ProjectMemberEntity> listByProject(String projectId) {
            return List.of(new ProjectMemberEntity(projectId, ASSIGNEE, ProjectRepository.ROLE_OWNER, Instant.now()));
        }

        public ProjectMemberEntity find(String projectId, String userId) { return null; }

        public int insert(ProjectMemberEntity member, String invitedBy) { return 1; }

        public int updateRole(String projectId, String userId, String role) { return 1; }

        public int delete(String projectId, String userId) { return 1; }
    }

    private static final class FakeNotifications extends NotificationCaseImpl {
        private final List<String> calls = new ArrayList<>();

        private FakeNotifications() { super(null, null); }

        @Override
        public void trySend(String userId, String type, String title, String body, String projectId) {
            calls.add(userId + ":" + type);
        }
    }

    private static final class FakeComments implements CanvasCommentRepository {
        private final List<Item> rows = new ArrayList<>();

        private Item add(Item item) { rows.add(0, item); return item; }

        private Item byId(String id) {
            return rows.stream().filter(row -> id.equals(row.id())).findFirst().orElseThrow();
        }

        public List<Item> listByProject(String projectId) { return List.copyOf(rows); }

        public Item findById(String projectId, String commentId) {
            return rows.stream().filter(row -> projectId.equals(row.projectId()) && commentId.equals(row.id()))
                    .findFirst().orElse(null);
        }

        public void insert(String id, String projectId, String authorUserId, String nodeId,
                           double canvasX, double canvasY, String body, String parentId, String assigneeUserId) {
            add(new Item(id, projectId, authorUserId, "当前用户", parentId, nodeId, canvasX, canvasY, body,
                    null, null, assigneeUserId, assigneeUserId == null ? null : "指派人", null, Instant.now()));
        }

        public int updateAssignee(String projectId, String commentId, String assigneeUserId) {
            Item row = findById(projectId, commentId);
            if (row == null || row.parentId() != null) return 0;
            replace(row, new Item(row.id(), row.projectId(), row.authorUserId(), row.authorName(), row.parentId(),
                    row.nodeId(), row.canvasX(), row.canvasY(), row.body(), row.resolvedAt(), row.resolvedByUserId(),
                    assigneeUserId, assigneeUserId == null ? null : "指派人", row.resolvedByName(), row.createdAt()));
            return 1;
        }

        public int markResolved(String projectId, String commentId, Instant resolvedAt, String resolvedByUserId) {
            Item row = findById(projectId, commentId);
            if (row == null || row.parentId() != null || row.resolvedAt() != null) return 0;
            replace(row, new Item(row.id(), row.projectId(), row.authorUserId(), row.authorName(), row.parentId(),
                    row.nodeId(), row.canvasX(), row.canvasY(), row.body(), resolvedAt, resolvedByUserId,
                    row.assigneeUserId(), row.assigneeName(), "当前用户", row.createdAt()));
            return 1;
        }

        public int reopen(String projectId, String commentId) {
            Item row = findById(projectId, commentId);
            if (row == null || row.parentId() != null || row.resolvedAt() == null) return 0;
            replace(row, new Item(row.id(), row.projectId(), row.authorUserId(), row.authorName(), row.parentId(),
                    row.nodeId(), row.canvasX(), row.canvasY(), row.body(), null, null,
                    row.assigneeUserId(), row.assigneeName(), null, row.createdAt()));
            return 1;
        }

        private void replace(Item old, Item next) {
            rows.set(rows.indexOf(old), next);
        }
    }
}
