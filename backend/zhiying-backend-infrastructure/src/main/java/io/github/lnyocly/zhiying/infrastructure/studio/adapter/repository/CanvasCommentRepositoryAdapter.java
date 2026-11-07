package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.ICanvasCommentDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class CanvasCommentRepositoryAdapter implements CanvasCommentRepository {
    private final ICanvasCommentDao dao;

    public CanvasCommentRepositoryAdapter(ICanvasCommentDao dao) {
        this.dao = dao;
    }

    @Override
    public List<Item> listByProject(String projectId) {
        return dao.listByProject(projectId);
    }

    @Override
    public Item findById(String projectId, String commentId) {
        return dao.findById(projectId, commentId);
    }

    @Override
    public void insert(String id, String projectId, String authorUserId, String nodeId,
                       double canvasX, double canvasY, String body, String parentId, String assigneeUserId) {
        dao.insert(id, projectId, authorUserId, nodeId, canvasX, canvasY, body, parentId, assigneeUserId);
    }

    @Override
    public int updateAssignee(String projectId, String commentId, String assigneeUserId) {
        return dao.updateAssignee(projectId, commentId, assigneeUserId);
    }

    @Override
    public int markResolved(String projectId, String commentId, Instant resolvedAt, String resolvedByUserId) {
        return dao.markResolved(projectId, commentId, resolvedAt, resolvedByUserId);
    }

    @Override
    public int reopen(String projectId, String commentId) {
        return dao.reopen(projectId, commentId);
    }
}
