package io.github.lnyocly.zhiying.cases.studio;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * C2 项目活动流：零新建表，聚合生成 / 评论 / 画布 op 三类真源，
 * 统一倒序、折叠高频 prop-patch、映射成员姓名并夹紧 limit。
 */
class ProjectActivityCaseTest {

    private static final String PROJECT_ID = "prj_activity";
    private static final Instant BASE = Instant.parse("2026-07-01T10:00:00Z");

    private final ObjectMapper json = new ObjectMapper();
    private final FakeProjects projects = new FakeProjects();
    private final FakeGenerationTasks generationTasks = new FakeGenerationTasks();
    private final FakeComments comments = new FakeComments();
    private final FakeOpLog opLog = new FakeOpLog();
    private final FakeMembers members = new FakeMembers();
    private ProjectActivityCase activity;

    @BeforeEach
    void setUp() {
        projects.roles.put(PROJECT_ID + "/usr_owner", ProjectRepository.ROLE_OWNER);
        activity = new ProjectActivityCase(new ProjectAccessGuard(projects, () -> "usr_owner"),
                generationTasks, comments, opLog, members, json);
    }

    @Test
    void aggregatesGenerationCommentAndCanvasInReverseChronologicalOrder() {
        members.add(PROJECT_ID, "usr_owner", "林遥", "lin@example.com");
        generationTasks.items.add(task("gen_1", GenerationTaskStatus.SUCCEEDED, "usr_owner", "node_shot_1",
                BASE.plusSeconds(300), "{\"referencePackage\":{\"shot\":{\"prompt\":\"雨夜追逐\"}}}"));
        comments.items.add(comment("cmt_1", null, "usr_owner", "左侧偏暗，补一盏灯", BASE.plusSeconds(200),
                BASE.plusSeconds(150), "usr_owner"));
        comments.items.add(comment("cmt_2", "cmt_1", "usr_owner", "已补光", BASE.plusSeconds(100), null, null));
        opLog.entries.add(new CollabOpLogRepository.TimedOpLogEntry(5, "agent:studio",
                "{\"op\":\"node-create\",\"node\":{\"id\":\"n_1\",\"title\":\"分镜 1\"}}", BASE.plusSeconds(400)));

        ProjectActivityCase.ProjectActivity result = activity.list(PROJECT_ID, 40);

        assertEquals(List.of("op_5", "gen_gen_1", "cmt_cmt_1_comment_created",
                "cmt_cmt_1_comment_resolved", "cmt_cmt_2_comment_replied"), ids(result));
        ProjectActivityCase.ActivityItem created = result.items().get(0);
        assertEquals("canvas", created.category());
        assertEquals("Studio Agent", created.actorName());
        assertEquals("新建节点 分镜 1", created.summary());
        assertEquals("n_1", created.nodeId());

        ProjectActivityCase.ActivityItem generation = result.items().get(1);
        assertEquals("generation", generation.category());
        assertEquals("generation_succeeded", generation.kind());
        assertEquals("林遥", generation.actorName());
        assertEquals("完成了视频生成（seedance-1.0）", generation.summary());
        assertEquals("雨夜追逐", generation.detail());
        assertEquals("node_shot_1", generation.nodeId());

        ProjectActivityCase.ActivityItem resolved = result.items().get(3);
        assertEquals("comment_resolved", resolved.kind());
        assertEquals("解决了画布评论", resolved.summary());
        assertEquals("林遥", resolved.actorName());

        ProjectActivityCase.ActivityItem replied = result.items().get(4);
        assertEquals("comment_replied", replied.kind());
        assertEquals("回复了画布评论", replied.summary());
        assertEquals("已补光", replied.detail());
    }

    @Test
    void foldsAdjacentPropPatchesOfTheSameActorAndNode() {
        opLog.entries.add(new CollabOpLogRepository.TimedOpLogEntry(3, "usr_owner",
                "{\"op\":\"prop-patch\",\"nodeId\":\"n_1\",\"pointer\":\"/box/x\",\"value\":12}", BASE.plusSeconds(30)));
        opLog.entries.add(new CollabOpLogRepository.TimedOpLogEntry(2, "usr_owner",
                "{\"op\":\"prop-patch\",\"nodeId\":\"n_1\",\"pointer\":\"/box/y\",\"value\":20}", BASE.plusSeconds(20)));
        opLog.entries.add(new CollabOpLogRepository.TimedOpLogEntry(1, "usr_owner",
                "{\"op\":\"prop-patch\",\"nodeId\":\"n_1\",\"pointer\":\"/title\",\"value\":\"新标题\"}", BASE.plusSeconds(10)));

        ProjectActivityCase.ProjectActivity result = activity.list(PROJECT_ID, 40);

        assertEquals(1, result.items().size());
        ProjectActivityCase.ActivityItem folded = result.items().get(0);
        assertEquals("更新了节点属性", folded.summary());
        assertEquals("n_1", folded.nodeId());
        assertEquals("op_3", folded.id());
        assertEquals(BASE.plusSeconds(30).toString(), folded.occurredAt());
    }

    @Test
    void clampsLimitAndTruncatesLongDetail() {
        String body = "雨".repeat(120);
        comments.items.add(comment("cmt_long", null, "usr_owner", body, BASE, null, null));
        comments.items.add(comment("cmt_2", null, "usr_owner", "第二", BASE.minusSeconds(10), null, null));
        comments.items.add(comment("cmt_3", null, "usr_owner", "第三", BASE.minusSeconds(20), null, null));

        ProjectActivityCase.ProjectActivity limited = activity.list(PROJECT_ID, 2);
        ProjectActivityCase.ProjectActivity zero = activity.list(PROJECT_ID, 0);
        ProjectActivityCase.ProjectActivity fallback = activity.list(PROJECT_ID, null);

        assertEquals(2, limited.items().size());
        assertEquals(1, zero.items().size());
        assertEquals(3, fallback.items().size());
        String detail = limited.items().get(0).detail();
        assertEquals(80, detail.length());
        assertTrue(detail.endsWith("…"));
        assertEquals("node_1", limited.items().get(0).nodeId());
    }

    @Test
    void deniesProjectsTheCallerCannotSee() {
        ApiProblem denied = assertThrows(ApiProblem.class, () -> activity.list("prj_other", 40));
        assertEquals("project_not_found", denied.code());
    }

    private static List<String> ids(ProjectActivityCase.ProjectActivity activity) {
        return activity.items().stream().map(ProjectActivityCase.ActivityItem::id).toList();
    }

    private GenerationTask task(String taskId, GenerationTaskStatus status, String ownerUserId, String shotId,
                                Instant completedAt, String payload) {
        return new GenerationTask(taskId, PROJECT_ID, shotId, "seedance-1.0", 1, "idem-" + taskId, "fp", null,
                payload, ownerUserId, status, "prov-1", List.of(), null,
                BASE, completedAt, completedAt, 0, null);
    }

    private CanvasCommentRepository.Item comment(String id, String parentId, String authorUserId, String body,
                                                 Instant createdAt, Instant resolvedAt, String resolvedByUserId) {
        return new CanvasCommentRepository.Item(id, PROJECT_ID, authorUserId, "林遥", parentId, "node_1",
                1, 2, body, resolvedAt, resolvedByUserId, null, null,
                resolvedByUserId == null ? null : "林遥", createdAt);
    }

    private static final class FakeProjects implements ProjectRepository {
        private final java.util.Map<String, String> roles = new java.util.HashMap<>();

        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return List.of();
        }

        public ProjectEntity findOwned(String id, String ownerUserId) {
            return null;
        }

        public int insert(ProjectEntity project) {
            return 0;
        }

        public int updateOwned(ProjectEntity project) {
            return 0;
        }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            return 0;
        }

        public String findRole(String projectId, String userId) {
            return roles.get(projectId + "/" + userId);
        }
    }

    private static final class FakeGenerationTasks implements GenerationTaskRepository {
        private final List<GenerationTask> items = new ArrayList<>();

        public GenerationTask save(GenerationTask task) {
            items.add(task);
            return task;
        }

        public Optional<GenerationTask> findById(String taskId) {
            return Optional.empty();
        }

        public Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey) {
            return Optional.empty();
        }

        public Optional<GenerationTask> findReusable(String projectId, String ownerUserId, String reuseFingerprint) {
            return Optional.empty();
        }

        public List<GenerationTask> findPending(int limit) {
            return List.of();
        }

        public List<GenerationTask> listRetryExhausted(int limit) {
            return List.of();
        }

        public List<GenerationTask> listRecent(int limit) {
            return items;
        }

        public List<GenerationTask> listByProject(String projectId, int limit) {
            return items.stream().limit(limit).toList();
        }

        public List<GenerationTask> listAdmin(int offset, int limit, String projectId, String status, String origin) {
            return List.of();
        }

        public long countAdmin(String projectId, String status, String origin) {
            return 0;
        }

        public List<GenerationTask> listByIntentNeedle(String projectId, String needle, int limit) {
            return List.of();
        }

        public List<GenerationTask> listEpisodeShots(String projectId, int limit) {
            return List.of();
        }

        public void cancel(String taskId) {
        }
    }

    private static final class FakeComments implements CanvasCommentRepository {
        private final List<Item> items = new ArrayList<>();

        public List<Item> listByProject(String projectId) {
            return items;
        }

        public Item findById(String projectId, String commentId) {
            return null;
        }

        public void insert(String id, String projectId, String authorUserId, String nodeId, double canvasX,
                           double canvasY, String body, String parentId, String assigneeUserId) {
        }

        public int updateAssignee(String projectId, String commentId, String assigneeUserId) {
            return 0;
        }

        public int markResolved(String projectId, String commentId, Instant resolvedAt, String resolvedByUserId) {
            return 0;
        }

        public int reopen(String projectId, String commentId) {
            return 0;
        }
    }

    private static final class FakeOpLog implements CollabOpLogRepository {
        private final List<TimedOpLogEntry> entries = new ArrayList<>();

        public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) {
            return 0;
        }

        public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) {
            return List.of();
        }

        public long countSince(String workspaceId, long afterSeq) {
            return 0;
        }

        public List<TimedOpLogEntry> listRecent(String workspaceId, int limit) {
            return entries.stream().limit(limit).toList();
        }
    }

    private static final class FakeMembers implements ProjectMemberRepository {
        private final List<ProjectMemberEntity> items = new ArrayList<>();

        void add(String projectId, String userId, String displayName, String email) {
            ProjectMemberEntity member = new ProjectMemberEntity(projectId, userId, ProjectRepository.ROLE_OWNER, BASE);
            member.setUserDisplayName(displayName);
            member.setUserEmail(email);
            items.add(member);
        }

        public List<ProjectMemberEntity> listByProject(String projectId) {
            return items;
        }

        public ProjectMemberEntity find(String projectId, String userId) {
            return null;
        }

        public int insert(ProjectMemberEntity member, String invitedBy) {
            return 0;
        }

        public int updateRole(String projectId, String userId, String role) {
            return 0;
        }

        public int delete(String projectId, String userId) {
            return 0;
        }
    }
}
