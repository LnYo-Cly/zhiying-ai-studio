package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectMemberDao;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class ProjectMemberRepositoryAdapter implements ProjectMemberRepository {
    private final IProjectMemberDao dao;

    public ProjectMemberRepositoryAdapter(IProjectMemberDao dao) {
        this.dao = dao;
    }

    public List<ProjectMemberEntity> listByProject(String projectId) { return dao.listByProject(projectId); }
    public ProjectMemberEntity find(String projectId, String userId) { return dao.find(projectId, userId); }
    public int insert(ProjectMemberEntity member, String invitedBy) {
        return dao.insert("pmb_" + java.util.UUID.randomUUID(), member.getProjectId(), member.getUserId(),
                member.getRole(), invitedBy);
    }
    public int updateRole(String projectId, String userId, String role) { return dao.updateRole(projectId, userId, role); }
    public int delete(String projectId, String userId) { return dao.delete(projectId, userId); }
}
