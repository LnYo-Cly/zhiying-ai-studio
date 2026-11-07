package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import java.time.Instant;
import java.util.List;

/** 画布评论（P2）：异步留言锚定节点/坐标；根评论带一层回复、指派与解决人。 */
public interface CanvasCommentRepository {

    List<Item> listByProject(String projectId);

    Item findById(String projectId, String commentId);

    void insert(String id, String projectId, String authorUserId, String nodeId,
                double canvasX, double canvasY, String body, String parentId, String assigneeUserId);

    int updateAssignee(String projectId, String commentId, String assigneeUserId);

    int markResolved(String projectId, String commentId, Instant resolvedAt, String resolvedByUserId);

    int reopen(String projectId, String commentId);

    record Item(String id, String projectId, String authorUserId, String authorName, String parentId,
                String nodeId, double canvasX, double canvasY, String body, Instant resolvedAt,
                String resolvedByUserId, String assigneeUserId, String assigneeName,
                String resolvedByName, Instant createdAt) {
    }
}
