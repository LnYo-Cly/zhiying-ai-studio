package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

/**
 * Y3-PR3 / G6：{@code agent_project_memory}（项目级跨会话记忆）。
 *
 * <p>检索用 pg_trgm：{@code text % #{query}} 走 {@code agent_project_memory_trgm_idx} GIN 索引，
 * {@code similarity()} 只做排序与阈值复核。阈值由适配器在事务里用
 * {@code set local pg_trgm.similarity_threshold} 设成 0.2——`set local` 随事务结束自动回滚，
 * 不会把阈值留在连接池里的连接上（连接池复用连接，`set` 会泄漏到后续请求）。
 */
@Mapper
public interface IAgentProjectMemoryDao {

    String COLUMNS = "id, project_id, workspace_id, user_id, kind, text, confidence, "
            + "source_run_id, source_session_id, text_hash, deleted_at, created_at, updated_at";

    /**
     * 事务级相似度阈值：`set local` 随 commit/rollback 自动复原，不会把 0.2 留在被连接池复用的连接上
     * （全局 `set` / `set_limit()` 会泄漏到后续请求）。适配器保证调用方处在同一事务里。
     */
    @Update("set local pg_trgm.similarity_threshold = 0.2")
    void applySimilarityThreshold();

    @Insert("""
            insert into agent_project_memory
                (id, project_id, workspace_id, user_id, kind, text, confidence,
                 source_run_id, source_session_id, text_hash, deleted_at, created_at, updated_at)
            values (#{id}, #{projectId}, #{workspaceId}, #{userId}, #{kind}, #{text}, #{confidence},
                    #{sourceRunId}, #{sourceSessionId}, #{textHash}, #{deletedAt}, #{createdAt}, #{updatedAt})
            on conflict (project_id, text_hash) where deleted_at is null do nothing
            """)
    int insert(AgentProjectMemoryEntity memory);

    @Select("""
            select id, project_id, workspace_id, user_id, kind, text, confidence,
                   source_run_id, source_session_id, text_hash, deleted_at, created_at, updated_at,
                   similarity(text, #{query}) as score
            from agent_project_memory
            where project_id = #{projectId}
              and deleted_at is null
              and (#{kind,jdbcType=VARCHAR} is null or kind = #{kind,jdbcType=VARCHAR})
              and text % #{query}
              and similarity(text, #{query}) >= #{minSimilarity}
            order by score desc, created_at desc
            limit #{limit}
            """)
    List<AgentProjectMemoryEntity> search(@Param("projectId") String projectId,
                                          @Param("kind") String kind,
                                          @Param("query") String query,
                                          @Param("minSimilarity") double minSimilarity,
                                          @Param("limit") int limit);

    @Select("""
            select id, project_id, workspace_id, user_id, kind, text, confidence,
                   source_run_id, source_session_id, text_hash, deleted_at, created_at, updated_at
            from agent_project_memory
            where project_id = #{projectId}
              and deleted_at is null
              and (#{kind,jdbcType=VARCHAR} is null or kind = #{kind,jdbcType=VARCHAR})
            order by created_at desc
            limit #{limit}
            """)
    List<AgentProjectMemoryEntity> listRecent(@Param("projectId") String projectId,
                                              @Param("kind") String kind,
                                              @Param("limit") int limit);

    @Update("""
            update agent_project_memory
            set deleted_at = #{deletedAt}, updated_at = #{deletedAt}
            where project_id = #{projectId}
              and id = #{memoryId}
              and deleted_at is null
            """)
    int softDelete(@Param("projectId") String projectId,
                   @Param("memoryId") String memoryId,
                   @Param("deletedAt") Instant deletedAt);

    @Update("""
            update agent_project_memory
            set deleted_at = #{deletedAt}, updated_at = #{deletedAt}
            where project_id = #{projectId}
              and deleted_at is null
            """)
    int softDeleteAll(@Param("projectId") String projectId, @Param("deletedAt") Instant deletedAt);

    @Select("select count(*) from agent_project_memory where project_id = #{projectId} and deleted_at is null")
    int countActive(@Param("projectId") String projectId);

    @Delete("delete from agent_project_memory where deleted_at is not null and deleted_at < #{cutoff}")
    int purgeDeletedBefore(@Param("cutoff") Instant cutoff);
}
