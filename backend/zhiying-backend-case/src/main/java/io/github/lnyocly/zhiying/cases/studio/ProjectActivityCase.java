package io.github.lnyocly.zhiying.cases.studio;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskViews;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * C2 项目活动流：零新建表，按需聚合三类既有真源——
 * generation_task（生成终态）、canvas_comment（评论/回复/解决）、workspace_op_log（画布协作）。
 * 输出统一倒序、高频 prop-patch 折叠、成员姓名映射；limit 夹在 1..100。
 */
@Service
public class ProjectActivityCase {

    public static final int DEFAULT_LIMIT = 40;
    public static final int MAX_LIMIT = 100;

    private static final int MAX_DETAIL_CHARS = 80;
    private static final int MAX_CANVAS_OPS = 150;

    private final ProjectAccessGuard accessGuard;
    private final GenerationTaskRepository generationTasks;
    private final CanvasCommentRepository comments;
    private final CollabOpLogRepository opLog;
    private final ProjectMemberRepository members;
    private final ObjectMapper mapper;

    public ProjectActivityCase(ProjectAccessGuard accessGuard, GenerationTaskRepository generationTasks,
                               CanvasCommentRepository comments, CollabOpLogRepository opLog,
                               ProjectMemberRepository members, ObjectMapper mapper) {
        this.accessGuard = accessGuard;
        this.generationTasks = generationTasks;
        this.comments = comments;
        this.opLog = opLog;
        this.members = members;
        this.mapper = mapper;
    }

    public record ActivityItem(String id, String category, String kind, String actorId, String actorName,
                               String summary, String detail, String nodeId, String occurredAt) {
    }

    public record ProjectActivity(String projectId, List<ActivityItem> items) {
    }

    public ProjectActivity list(String projectId, Integer limit) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        int effective = effectiveLimit(limit);
        Map<String, String> names = memberNames(projectId);
        List<ActivityItem> items = new ArrayList<>();
        items.addAll(generationItems(projectId, effective, names));
        items.addAll(commentItems(projectId, names));
        items.addAll(canvasItems(projectId, effective, names));
        // occurredAt 统一是 Instant.toString()（UTC 定长），字典序即时间序。
        items.sort(Comparator.comparing(ActivityItem::occurredAt).reversed());
        List<ActivityItem> limited = items.size() <= effective ? items : items.subList(0, effective);
        return new ProjectActivity(projectId, List.copyOf(limited));
    }

    private static int effectiveLimit(Integer limit) {
        if (limit == null) return DEFAULT_LIMIT;
        return Math.max(1, Math.min(limit, MAX_LIMIT));
    }

    // ---- 生成动态 ----

    private List<ActivityItem> generationItems(String projectId, int limit, Map<String, String> names) {
        List<ActivityItem> items = new ArrayList<>();
        for (GenerationTask task : generationTasks.listByProject(projectId, limit)) {
            boolean succeeded = task.status() == GenerationTaskStatus.SUCCEEDED;
            boolean failed = task.status() == GenerationTaskStatus.FAILED;
            if (!succeeded && !failed) continue;
            Instant at = firstNonNull(task.completedAt(), task.updatedAt(), task.createdAt());
            if (at == null) continue;
            String model = task.model() == null ? "" : task.model();
            items.add(new ActivityItem(
                    "gen_" + task.taskId(),
                    "generation",
                    succeeded ? "generation_succeeded" : "generation_failed",
                    nullToEmpty(task.ownerUserId()),
                    actorName(names, task.ownerUserId()),
                    (succeeded ? "完成了视频生成（" : "生成任务失败（") + model + "）",
                    GenerationTaskViews.promptExcerpt(task.requestPayloadJson(), MAX_DETAIL_CHARS),
                    blankToNull(task.shotId()),
                    at.toString()));
        }
        return items;
    }

    // ---- 评论审阅动态 ----

    private List<ActivityItem> commentItems(String projectId, Map<String, String> names) {
        List<ActivityItem> items = new ArrayList<>();
        for (CanvasCommentRepository.Item comment : comments.listByProject(projectId)) {
            boolean reply = comment.parentId() != null;
            String authorId = nullToEmpty(comment.authorUserId());
            items.add(new ActivityItem(
                    "cmt_" + comment.id() + (reply ? "_comment_replied" : "_comment_created"),
                    "comment",
                    reply ? "comment_replied" : "comment_created",
                    authorId,
                    firstNonBlank(comment.authorName(), actorName(names, authorId)),
                    reply ? "回复了画布评论" : "发表了画布评论",
                    excerpt(comment.body()),
                    blankToNull(comment.nodeId()),
                    comment.createdAt() == null ? "" : comment.createdAt().toString()));
            if (!reply && comment.resolvedAt() != null) {
                String resolver = firstNonBlank(comment.resolvedByUserId(), comment.authorUserId());
                items.add(new ActivityItem(
                        "cmt_" + comment.id() + "_comment_resolved",
                        "comment",
                        "comment_resolved",
                        nullToEmpty(resolver),
                        firstNonBlank(comment.resolvedByName(), actorName(names, resolver)),
                        "解决了画布评论",
                        null,
                        blankToNull(comment.nodeId()),
                        comment.resolvedAt().toString()));
            }
        }
        return items;
    }

    // ---- 画布与世界书协作动态（相邻同类 op 折叠） ----

    private List<ActivityItem> canvasItems(String projectId, int limit, Map<String, String> names) {
        List<CollabOpLogRepository.TimedOpLogEntry> entries =
                new ArrayList<>(opLog.listRecent(projectId, Math.min(limit * 3, MAX_CANVAS_OPS)));
        Collections.reverse(entries); // seq 倒序 → 时间正序，便于折叠相邻 op
        List<ActivityItem> items = new ArrayList<>();
        String previousKey = null;
        for (CollabOpLogRepository.TimedOpLogEntry entry : entries) {
            CanvasOp op = canvasOp(entry.opJson());
            if (op == null) continue;
            String key = entry.actorId() + "|" + op.type() + "|" + op.targetKey();
            ActivityItem item = new ActivityItem(
                    "op_" + entry.seq(),
                    "canvas",
                    op.type(),
                    nullToEmpty(entry.actorId()),
                    actorName(names, entry.actorId()),
                    op.summary(),
                    null,
                    op.nodeId(),
                    entry.createdAt() == null ? "" : entry.createdAt().toString());
            if (key.equals(previousKey) && !items.isEmpty()) {
                items.set(items.size() - 1, item); // 折叠：保留最新一条的 id/时间/摘要
            } else {
                items.add(item);
            }
            previousKey = key;
        }
        return items;
    }

    private record CanvasOp(String type, String targetKey, String summary, String nodeId) {
    }

    private CanvasOp canvasOp(String opJson) {
        if (opJson == null || opJson.isBlank()) return null;
        try {
            JsonNode op = mapper.readTree(opJson);
            String type = op.path("op").asText("");
            JsonNode node = op.path("node");
            return switch (type) {
                case "node-create" -> new CanvasOp(type, node.path("id").asText(""),
                        "新建节点 " + node.path("title").asText(""), blankToNull(node.path("id").asText("")));
                case "node-delete" -> new CanvasOp(type, op.path("nodeId").asText(""),
                        "删除了画布节点", blankToNull(op.path("nodeId").asText("")));
                case "prop-patch" -> new CanvasOp(type, op.path("nodeId").asText(""),
                        "更新了节点属性", blankToNull(op.path("nodeId").asText("")));
                case "worldbook-upsert" -> new CanvasOp(type, op.path("entry").path("id").asText(""),
                        "更新了世界书设定", null);
                case "worldbook-delete" -> new CanvasOp(type, op.path("entryId").asText(""),
                        "删除了世界书条目", null);
                case "doc-patch" -> new CanvasOp(type, op.path("field").asText(""),
                        "修改了画布标题/提示词", null);
                default -> null;
            };
        } catch (Exception exception) {
            return null;
        }
    }

    // ---- 成员姓名 ----

    private Map<String, String> memberNames(String projectId) {
        Map<String, String> names = new HashMap<>();
        for (ProjectMemberEntity member : members.listByProject(projectId)) {
            names.put(member.getUserId(), displayName(member.getUserDisplayName(), member.getUserEmail(), member.getUserId()));
        }
        return names;
    }

    private static String displayName(String displayName, String email, String userId) {
        if (displayName != null && !displayName.isBlank()) return displayName;
        if (email != null && email.contains("@")) return email.substring(0, email.indexOf('@'));
        return nullToEmpty(userId).substring(0, Math.min(8, nullToEmpty(userId).length()));
    }

    private static String actorName(Map<String, String> names, String actorId) {
        String id = nullToEmpty(actorId);
        if (id.isBlank()) return "";
        if (id.equals("agent") || id.startsWith("agent:")) return "Studio Agent";
        String name = names.get(id);
        if (name != null && !name.isBlank()) return name;
        return id.substring(0, Math.min(8, id.length()));
    }

    private static String excerpt(String text) {
        if (text == null) return null;
        String collapsed = text.replaceAll("[\\s\\u3000]+", " ").trim();
        if (collapsed.isEmpty()) return null;
        return collapsed.length() <= MAX_DETAIL_CHARS
                ? collapsed
                : collapsed.substring(0, MAX_DETAIL_CHARS - 1) + "…";
    }

    private static Instant firstNonNull(Instant... values) {
        for (Instant value : values) {
            if (value != null) return value;
        }
        return null;
    }

    private static String firstNonBlank(String first, String second) {
        if (first != null && !first.isBlank()) return first;
        return second == null ? "" : second;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
