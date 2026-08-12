package io.github.lnyocly.zhiying.infrastructure.agent.dao;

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
}
