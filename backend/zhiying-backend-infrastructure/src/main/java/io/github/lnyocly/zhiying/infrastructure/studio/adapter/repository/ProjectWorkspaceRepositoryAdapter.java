package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectWorkspaceDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;

@Repository
public class ProjectWorkspaceRepositoryAdapter implements ProjectWorkspaceRepository {
    private final IProjectWorkspaceDao dao;
    public ProjectWorkspaceRepositoryAdapter(IProjectWorkspaceDao dao) { this.dao = dao; }
    public ProjectWorkspaceEntity find(String projectId) { return dao.find(projectId); }
    public int insert(ProjectWorkspaceEntity workspace) { return dao.insert(workspace); }
    public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) {
        return dao.updateIfRevision(projectId, expectedRevision, documentJson, updatedAt, updatedBy);
    }

    @Override
    public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor findLastEditor(String projectId) {
        return dao.findLastEditor(projectId);
    }
    @Override
    public Long findRevision(String projectId) { return dao.findRevision(projectId); }

    @Override
    public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq,
                             Instant updatedAt, String updatedBy) {
        int updated = dao.flushDocument(projectId, expectedRevision, documentJson, lastAppliedSeq, updatedAt, updatedBy);
        if (updated != 0) {
            return updated;
        }
        if (expectedRevision != 0) {
            // 行存在但 revision 已被并发写者推进：不覆盖，交给房间按 findSnapshot 重载后重试
            return 0;
        }
        // 冷启动首写：行尚不存在（房间加载时 revision=0）→ INSERT；REST 并发建行撞键则让房间重载
        try {
            ProjectWorkspaceEntity created = new ProjectWorkspaceEntity(projectId, documentJson, 1, updatedAt);
            created.setUpdatedBy(updatedBy);
            created.setLastAppliedSeq(lastAppliedSeq); // 行基线必须与已写入 document 的 seq 一致，否则重载会重放整段 op_log
            return dao.insert(created);
        } catch (org.springframework.dao.DuplicateKeyException exception) {
            return 0;
        }
    }

    @Override
    public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot findSnapshot(String projectId) {
        return dao.findSnapshot(projectId);
    }
}
