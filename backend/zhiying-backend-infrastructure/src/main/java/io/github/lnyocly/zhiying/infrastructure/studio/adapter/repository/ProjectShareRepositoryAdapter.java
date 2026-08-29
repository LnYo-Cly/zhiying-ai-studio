package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectShareRepository;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IShareColumnDao;
import org.springframework.stereotype.Repository;

@Repository
public class ProjectShareRepositoryAdapter implements ProjectShareRepository {
    private final IShareColumnDao dao;

    public ProjectShareRepositoryAdapter(IShareColumnDao dao) {
        this.dao = dao;
    }

    @Override
    public void updateShare(String projectId, String token, boolean enabled) {
        dao.updateShare(projectId, token, enabled);
    }

    @Override
    public boolean isEnabled(String projectId) {
        Boolean enabled = dao.isEnabled(projectId);
        return Boolean.TRUE.equals(enabled);
    }

    @Override
    public String tokenOf(String projectId) {
        return dao.tokenOf(projectId);
    }
}
