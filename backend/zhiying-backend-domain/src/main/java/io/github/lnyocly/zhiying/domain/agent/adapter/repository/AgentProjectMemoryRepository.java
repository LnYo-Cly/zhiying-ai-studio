package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;

import java.time.Instant;
import java.util.List;

/**
 * 项目级跨会话记忆（Y3-PR3 / G6，表 {@code agent_project_memory}）。
 *
 * <p>读写都以 {@code project_id} 为租户边界；{@code deleted_at is null} 是「可见」的唯一口径——
 * 软删行对检索与列表立即不可见。去重由 {@code (project_id, text_hash) where deleted_at is null}
 * 唯一索引保证，重复投递因此幂等（{@link #insert} 返回 0）。
 */
public interface AgentProjectMemoryRepository {

    /** @return 1 新写入；0 命中唯一索引（同项目已有同样文本） */
    int insert(AgentProjectMemoryEntity memory);

    /** 相似度检索：{@code text % query} 走 trgm GIN 索引，按 similarity 倒序。 */
    List<AgentProjectMemoryEntity> search(String projectId, String kind, String query, int limit);

    /** 列表：最近沉淀的若干条（不涉及相似度，供项目设置页）。 */
    List<AgentProjectMemoryEntity> listRecent(String projectId, String kind, int limit);

    /** 单条软删（项目内）；@return 1 已删，0 不存在或已删 */
    int softDelete(String projectId, String memoryId, Instant deletedAt);

    /** 清空本项目全部可见记忆；@return 影响行数 */
    int softDeleteAll(String projectId, Instant deletedAt);

    /** 配额判定：本项目当前可见条数。 */
    int countActive(String projectId);

    /** 30 天物理清理：删除 {@code deleted_at < cutoff} 的行；@return 清理行数 */
    int purgeDeletedBefore(Instant cutoff);
}
