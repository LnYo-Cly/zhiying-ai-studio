package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import java.time.Instant;
import java.util.List;

/** 画布评论（P2）：异步留言锚定节点/坐标。 */
public interface CanvasCommentRepository {

    List<Item> listByProject(String projectId);

    void insert(String id, String projectId, String authorUserId, String nodeId,
                double canvasX, double canvasY, String body);

    int markResolved(String projectId, String commentId, Instant resolvedAt);

    record Item(String id, String projectId, String authorUserId, String authorName, String nodeId,
                double canvasX, double canvasY, String body, Instant resolvedAt, Instant createdAt) {
    }
}
