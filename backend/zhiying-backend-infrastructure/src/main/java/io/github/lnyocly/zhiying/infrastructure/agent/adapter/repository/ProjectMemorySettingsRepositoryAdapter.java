package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;

/** {@link ProjectMemorySettingsRepository} 的 MyBatis 实现：读写 {@code studio_project.agent_memory_enabled}。 */
@Repository
public class ProjectMemorySettingsRepositoryAdapter implements ProjectMemorySettingsRepository {

    private final IProjectDao dao;

    public ProjectMemorySettingsRepositoryAdapter(IProjectDao dao) {
        this.dao = dao;
    }

    @Override
    public boolean isEnabled(String projectId) {
        return dao.isAgentMemoryEnabled(projectId);
    }

    @Override
    public int updateEnabled(String projectId, boolean enabled, Instant updatedAt) {
        return dao.updateAgentMemoryEnabled(projectId, enabled, updatedAt);
    }
}
