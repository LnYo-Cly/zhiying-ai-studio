package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Mapper
public interface ISkillCatalogDao {

    @Select("""
            select id as "publicId", runtime_name as "runtimeName", display_name as "displayName",
                   description, icon_asset_id as "iconAssetId", category, price_credits as "priceCredits",
                   enabled as "available", disable_model_invocation as "disableModelInvocation",
                   sort_order as "sortOrder", content
            from agent_skill
            where deleted_at is null
            order by sort_order, id
            """)
    List<Map<String, Object>> listAll();

    @Insert("""
            insert into agent_skill
                (id, runtime_name, display_name, description, icon_asset_id, category, price_credits,
                 enabled, disable_model_invocation, sort_order, content, created_at, updated_at)
            values
                (#{publicId}, #{runtimeName}, #{displayName}, #{description}, #{iconAssetId}, #{category},
                #{priceCredits}, #{available}, #{disableModelInvocation}, #{sortOrder}, #{content}, #{now}, #{now})
            on conflict (id) do update set
                runtime_name = excluded.runtime_name,
                display_name = excluded.display_name,
                description = excluded.description,
                icon_asset_id = excluded.icon_asset_id,
                category = excluded.category,
                price_credits = excluded.price_credits,
                enabled = excluded.enabled,
                disable_model_invocation = excluded.disable_model_invocation,
                sort_order = excluded.sort_order,
                content = excluded.content,
                version = agent_skill.version + 1,
                deleted_at = null,
                updated_at = excluded.updated_at
            """)
    int upsert(@Param("publicId") String publicId,
               @Param("runtimeName") String runtimeName,
               @Param("displayName") String displayName,
               @Param("description") String description,
               @Param("iconAssetId") String iconAssetId,
               @Param("category") String category,
               @Param("priceCredits") int priceCredits,
               @Param("available") boolean available,
               @Param("disableModelInvocation") boolean disableModelInvocation,
               @Param("sortOrder") int sortOrder,
               @Param("content") String content,
               @Param("now") Instant now);

    @Update("update agent_skill set enabled = false, deleted_at = now(), version = version + 1, updated_at = now() "
            + "where id = #{publicId} and deleted_at is null")
    int delete(@Param("publicId") String publicId);

    /** One active row by model-visible runtime name; disabled or deleted skills stay invisible. */
    @Select("""
            select id as "publicId", runtime_name as "runtimeName", display_name as "displayName",
                   description, icon_asset_id as "iconAssetId", category, price_credits as "priceCredits",
                   enabled as "available", disable_model_invocation as "disableModelInvocation",
                   sort_order as "sortOrder", content
            from agent_skill
            where runtime_name = #{runtimeName} and enabled and deleted_at is null
            """)
    Map<String, Object> findAvailableByRuntimeName(@Param("runtimeName") String runtimeName);

    /**
     * Serializes the built-in installer across processes (api + worker start against one database):
     * a transaction-scoped advisory lock, released at commit.
     */
    @Select("select pg_advisory_xact_lock(hashtext('agent_skill.builtin_install'))::text")
    String lockBuiltinInstall();

    /** Installer lookup: the active row wins over a soft-deleted one with the same runtime name. */
    @Select("""
            select id as "publicId", content, version, builtin_version as "builtinVersion",
                   builtin_row_version as "builtinRowVersion", deleted_at as "deletedAt"
            from agent_skill
            where runtime_name = #{runtimeName}
            order by (deleted_at is null) desc, id
            limit 1
            """)
    Map<String, Object> findAnyByRuntimeName(@Param("runtimeName") String runtimeName);

    @Insert("""
            insert into agent_skill
                (id, runtime_name, display_name, description, category, price_credits, enabled,
                 disable_model_invocation, sort_order, content, version, builtin_version,
                 builtin_row_version, created_at, updated_at)
            values
                (#{id}, #{runtimeName}, #{displayName}, #{description}, #{category}, 0, true,
                 false, 0, #{content}, 1, #{packageVersion}, 1, #{now}, #{now})
            """)
    int insertBuiltin(@Param("id") String id,
                      @Param("runtimeName") String runtimeName,
                      @Param("displayName") String displayName,
                      @Param("description") String description,
                      @Param("category") String category,
                      @Param("content") String content,
                      @Param("packageVersion") int packageVersion,
                      @Param("now") Instant now);

    /**
     * Content/metadata update for a package-owned row that the admin has not edited.
     * Both counters move together: the new row version is the new "not edited" baseline.
     */
    @Update("""
            update agent_skill set
                display_name = #{displayName},
                description = #{description},
                category = #{category},
                content = #{content},
                builtin_version = #{packageVersion},
                builtin_row_version = version + 1,
                version = version + 1,
                updated_at = #{now}
            where id = #{id}
            """)
    int updateBuiltin(@Param("id") String id,
                      @Param("displayName") String displayName,
                      @Param("description") String description,
                      @Param("category") String category,
                      @Param("content") String content,
                      @Param("packageVersion") int packageVersion,
                      @Param("now") Instant now);

    @Select("select path from agent_skill_file where skill_id = #{skillId} order by path")
    List<String> listFilePaths(@Param("skillId") String skillId);

    @Select("select content from agent_skill_file where skill_id = #{skillId} and path = #{path}")
    String findFileContent(@Param("skillId") String skillId, @Param("path") String path);

    @Delete("delete from agent_skill_file where skill_id = #{skillId}")
    int deleteFiles(@Param("skillId") String skillId);

    @Insert("""
            insert into agent_skill_file (skill_id, path, content, created_at, updated_at)
            values (#{skillId}, #{path}, #{content}, #{now}, #{now})
            """)
    int insertFile(@Param("skillId") String skillId,
                   @Param("path") String path,
                   @Param("content") String content,
                   @Param("now") Instant now);
}
