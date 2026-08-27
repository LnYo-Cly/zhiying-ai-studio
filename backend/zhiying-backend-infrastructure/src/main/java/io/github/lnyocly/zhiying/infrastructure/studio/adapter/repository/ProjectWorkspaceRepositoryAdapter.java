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
    public int flushDocument(String projectId, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) {
        return dao.flushDocument(projectId, documentJson, lastAppliedSeq, updatedAt, updatedBy);
    }

    @Override
    public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot findSnapshot(String projectId) {
        return dao.findSnapshot(projectId);
    }
}
