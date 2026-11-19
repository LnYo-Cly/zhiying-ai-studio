package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@Repository
public class ProjectRepositoryAdapter implements ProjectRepository {
    private final IProjectDao dao;
    public ProjectRepositoryAdapter(IProjectDao dao) { this.dao = dao; }
    public List<ProjectEntity> listByOwner(String ownerUserId) { return dao.listByOwner(ownerUserId); }
    public ProjectEntity findOwned(String id, String ownerUserId) { return dao.findOwned(id, ownerUserId); }
    public int insert(ProjectEntity project) { return dao.insert(project); }
    public int updateOwned(ProjectEntity project) { return dao.updateOwned(project); }
    public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return dao.softDeleteOwned(id, ownerUserId, deletedAt, updatedAt); }
    public String findRole(String projectId, String userId) { return dao.findRole(projectId, userId); }

    public ProjectActionPolicy findActionPolicy(String projectId) {
        Map<String, Object> row = dao.findActionPolicy(projectId);
        if (row == null) return ProjectActionPolicy.ALLOW_ALL;
        return new ProjectActionPolicy(
                !Boolean.FALSE.equals(row.get("editor_can_approve_agent")),
                !Boolean.FALSE.equals(row.get("editor_can_generate_video")));
    }

    public int updateActionPolicy(String projectId, ProjectActionPolicy policy) {
        return dao.updateActionPolicy(projectId, policy.editorCanApproveAgent(),
                policy.editorCanGenerateVideo(), Instant.now());
    }
}
