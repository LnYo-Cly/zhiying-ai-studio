package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentProjectMemoryDao;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * {@link AgentProjectMemoryRepository} 的 MyBatis 实现（Y3-PR3 / G6）。
 *
 * <p>只有 {@link #search} 需要事务：它先 `set local pg_trgm.similarity_threshold = 0.2`
 * 再查，事务结束阈值自动复原，不存在全局副作用（见 {@link IAgentProjectMemoryDao}）。
 */
@Repository
public class AgentProjectMemoryRepositoryAdapter implements AgentProjectMemoryRepository {

    /** 与 SQL 里的 `similarity(...) >= ?` 保持一致：阈值低于它就不算「相关」。 */
    public static final double MIN_SIMILARITY = 0.2d;

    private final IAgentProjectMemoryDao dao;

    public AgentProjectMemoryRepositoryAdapter(IAgentProjectMemoryDao dao) {
        this.dao = dao;
    }

    @Override
    public int insert(AgentProjectMemoryEntity memory) {
        return dao.insert(memory);
    }

    @Override
    @Transactional
    public List<AgentProjectMemoryEntity> search(String projectId, String kind, String query, int limit) {
        dao.applySimilarityThreshold();
        return dao.search(projectId, blankToNull(kind), query, MIN_SIMILARITY, limit);
    }

    @Override
    public List<AgentProjectMemoryEntity> listRecent(String projectId, String kind, int limit) {
        return dao.listRecent(projectId, blankToNull(kind), limit);
    }

    @Override
    public int softDelete(String projectId, String memoryId, Instant deletedAt) {
        return dao.softDelete(projectId, memoryId, deletedAt);
    }

    @Override
    public int softDeleteAll(String projectId, Instant deletedAt) {
        return dao.softDeleteAll(projectId, deletedAt);
    }

    @Override
    public int countActive(String projectId) {
        return dao.countActive(projectId);
    }

    @Override
    public int purgeDeletedBefore(Instant cutoff) {
        return dao.purgeDeletedBefore(cutoff);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
