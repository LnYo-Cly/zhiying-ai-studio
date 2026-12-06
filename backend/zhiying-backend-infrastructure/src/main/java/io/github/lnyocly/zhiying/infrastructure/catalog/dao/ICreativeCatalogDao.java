package io.github.lnyocly.zhiying.infrastructure.catalog.dao;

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
public interface ICreativeCatalogDao {

    @Select("""
            <script>
            select i.id, i.kind, i.name, i.preview_uri as "previewUri",
                   i.prompt_payload::text as "promptPayloadJson",
                   i.author_id as "authorId", i.author_name as "authorName",
                   i.commercial, i.tags::text as "tagsJson", i.sort_rank as "sortRank",
                   i.usage_count as "usageCount", i.status,
                   i.model_constraints::text as "modelConstraintsJson",
                   case when f.user_id is null then false else true end as favorited
            from creative_catalog_item i
            left join creative_catalog_favorite f
              on f.item_id = i.id and f.user_id = #{userId}
            where i.status = 'active'
              and i.author_id = 'official'
              <if test="kind != null and kind != ''">and i.kind = #{kind}</if>
              <if test="q != null and q != ''">and (i.name ilike concat('%', #{q}, '%') or i.author_name ilike concat('%', #{q}, '%'))</if>
              <if test="tag != null and tag != ''">and i.tags::text ilike concat('%', #{tag}, '%')</if>
              <if test="favoritesOnly">and f.user_id is not null</if>
            order by i.sort_rank, i.usage_count desc, i.id
            limit #{limit} offset #{offset}
            </script>
            """)
    List<Map<String, Object>> list(
            @Param("kind") String kind,
            @Param("q") String q,
            @Param("tag") String tag,
            @Param("favoritesOnly") boolean favoritesOnly,
            @Param("userId") String userId,
            @Param("limit") int limit,
            @Param("offset") int offset
    );

    @Select("""
            <script>
            select count(1)
            from creative_catalog_item i
            left join creative_catalog_favorite f
              on f.item_id = i.id and f.user_id = #{userId}
            where i.status = 'active'
              and i.author_id = 'official'
              <if test="kind != null and kind != ''">and i.kind = #{kind}</if>
              <if test="q != null and q != ''">and (i.name ilike concat('%', #{q}, '%') or i.author_name ilike concat('%', #{q}, '%'))</if>
              <if test="tag != null and tag != ''">and i.tags::text ilike concat('%', #{tag}, '%')</if>
              <if test="favoritesOnly">and f.user_id is not null</if>
            </script>
            """)
    long count(
            @Param("kind") String kind,
            @Param("q") String q,
            @Param("tag") String tag,
            @Param("favoritesOnly") boolean favoritesOnly,
            @Param("userId") String userId
    );

    @Select("""
            select i.id, i.kind, i.name, i.preview_uri as "previewUri",
                   i.prompt_payload::text as "promptPayloadJson",
                   i.author_id as "authorId", i.author_name as "authorName",
                   i.commercial, i.tags::text as "tagsJson", i.sort_rank as "sortRank",
                   i.usage_count as "usageCount", i.status,
                   i.model_constraints::text as "modelConstraintsJson",
                   case when f.user_id is null then false else true end as favorited
            from creative_catalog_item i
            left join creative_catalog_favorite f
              on f.item_id = i.id and f.user_id = #{userId}
            where i.id = #{id}
            """)
    Map<String, Object> find(@Param("id") String id, @Param("userId") String userId);

    @Select("""
            <script>
            select i.id, i.kind, i.name, i.preview_uri as "previewUri",
                   i.prompt_payload::text as "promptPayloadJson",
                   i.author_id as "authorId", i.author_name as "authorName",
                   i.commercial, i.tags::text as "tagsJson", i.sort_rank as "sortRank",
                   i.usage_count as "usageCount", i.status,
                   i.model_constraints::text as "modelConstraintsJson",
                   case when f.user_id is null then false else true end as favorited
            from (
              select item_id, max(created_at) as last_used_at
              from creative_catalog_usage
              where user_id = #{userId}
              group by item_id
            ) u
            join creative_catalog_item i on i.id = u.item_id
            left join creative_catalog_favorite f
              on f.item_id = i.id and f.user_id = #{userId}
            where i.status = 'active'
              and (i.author_id = 'official' or i.author_id = #{userId})
              <if test="kind != null and kind != ''">and i.kind = #{kind}</if>
            order by u.last_used_at desc, i.id asc
            limit #{limit}
            </script>
            """)
    List<Map<String, Object>> recent(@Param("kind") String kind, @Param("userId") String userId, @Param("limit") int limit);

    @Select("""
            <script>
            select i.id, i.kind, i.name, i.preview_uri as "previewUri",
                   i.prompt_payload::text as "promptPayloadJson",
                   i.author_id as "authorId", i.author_name as "authorName",
                   i.commercial, i.tags::text as "tagsJson", i.sort_rank as "sortRank",
                   i.usage_count as "usageCount", i.status,
                   i.model_constraints::text as "modelConstraintsJson",
                   case when f.user_id is null then false else true end as favorited
            from creative_catalog_item i
            left join creative_catalog_favorite f
              on f.item_id = i.id and f.user_id = #{userId}
            where i.status = 'active'
              and i.author_id = #{userId}
              <if test="kind != null and kind != ''">and i.kind = #{kind}</if>
            order by i.created_at desc
            limit #{limit} offset #{offset}
            </script>
            """)
    List<Map<String, Object>> listMine(
            @Param("kind") String kind,
            @Param("userId") String userId,
            @Param("limit") int limit,
            @Param("offset") int offset
    );

    @Select("""
            <script>
            select count(1)
            from creative_catalog_item i
            where i.status = 'active'
              and i.author_id = #{userId}
              <if test="kind != null and kind != ''">and i.kind = #{kind}</if>
            </script>
            """)
    long countMine(@Param("kind") String kind, @Param("userId") String userId);

    @Delete("delete from creative_catalog_item where id = #{id} and author_id = #{userId}")
    int deleteMine(@Param("id") String id, @Param("userId") String userId);

    @Insert("""
            insert into creative_catalog_favorite (user_id, item_id, created_at)
            values (#{userId}, #{itemId}, #{now})
            on conflict do nothing
            """)
    int addFavorite(@Param("userId") String userId, @Param("itemId") String itemId, @Param("now") Instant now);

    @Delete("delete from creative_catalog_favorite where user_id = #{userId} and item_id = #{itemId}")
    int removeFavorite(@Param("userId") String userId, @Param("itemId") String itemId);

    @Insert("""
            insert into creative_catalog_usage (id, user_id, item_id, submission_id, node_id, created_at)
            values (#{id}, #{userId}, #{itemId}, #{submissionId}, #{nodeId}, #{now})
            on conflict do nothing
            """)
    int insertUsage(
            @Param("id") String id,
            @Param("userId") String userId,
            @Param("itemId") String itemId,
            @Param("submissionId") String submissionId,
            @Param("nodeId") String nodeId,
            @Param("now") Instant now
    );

    @Update("update creative_catalog_item set usage_count = usage_count + 1, updated_at = #{now} where id = #{itemId}")
    int bumpUsage(@Param("itemId") String itemId, @Param("now") Instant now);

    @Insert("""
            insert into creative_catalog_item (
                id, kind, name, preview_uri, prompt_payload, author_id, author_name, commercial,
                tags, sort_rank, usage_count, status, model_constraints, created_at, updated_at
            ) values (
                #{id}, #{kind}, #{name}, #{previewUri}, cast(#{promptPayloadJson} as jsonb),
                #{authorId}, #{authorName}, #{commercial}, cast(#{tagsJson} as jsonb),
                #{sortRank}, #{usageCount}, #{status}, cast(#{modelConstraintsJson} as jsonb),
                #{now}, #{now}
            )
            on conflict (id) do update set
                kind = excluded.kind,
                name = excluded.name,
                preview_uri = excluded.preview_uri,
                prompt_payload = excluded.prompt_payload,
                author_name = excluded.author_name,
                commercial = excluded.commercial,
                tags = excluded.tags,
                sort_rank = excluded.sort_rank,
                status = excluded.status,
                model_constraints = excluded.model_constraints,
                updated_at = excluded.updated_at
            """)
    int upsert(
            @Param("id") String id,
            @Param("kind") String kind,
            @Param("name") String name,
            @Param("previewUri") String previewUri,
            @Param("promptPayloadJson") String promptPayloadJson,
            @Param("authorId") String authorId,
            @Param("authorName") String authorName,
            @Param("commercial") boolean commercial,
            @Param("tagsJson") String tagsJson,
            @Param("sortRank") int sortRank,
            @Param("usageCount") long usageCount,
            @Param("status") String status,
            @Param("modelConstraintsJson") String modelConstraintsJson,
            @Param("now") Instant now
    );
}
