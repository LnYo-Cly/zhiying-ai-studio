package io.github.lnyocly.zhiying.infrastructure.library.dao;

import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Mapper
public interface IAssetDao {

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where project_id = #{projectId}
              and exists (select 1 from v_project_access a
                          where a.project_id = library_asset.project_id
                            and a.user_id = #{ownerUserId})
              and deleted_at is null
            order by updated_at desc
            """)
    List<AssetPO> listByProject(
            @Param("projectId") String projectId,
            @Param("ownerUserId") String ownerUserId
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where id = #{assetId}
              and project_id = #{projectId}
              and exists (select 1 from v_project_access a
                          where a.project_id = library_asset.project_id
                            and a.user_id = #{ownerUserId})
              and deleted_at is null
            """)
    AssetPO findOwned(
            @Param("projectId") String projectId,
            @Param("assetId") String assetId,
            @Param("ownerUserId") String ownerUserId
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where id = #{assetId}
              and project_id = #{projectId}
              and exists (select 1 from v_project_access a
                          where a.project_id = library_asset.project_id
                            and a.user_id = #{ownerUserId})
              and deleted_at is null
            for update
            """)
    AssetPO lockOwned(
            @Param("projectId") String projectId,
            @Param("assetId") String assetId,
            @Param("ownerUserId") String ownerUserId
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where id = #{assetId}
              and exists (select 1 from v_project_access a
                          where a.project_id = library_asset.project_id
                            and a.user_id = #{userId})
              and deleted_at is null
            """)
    AssetPO findReadable(
            @Param("assetId") String assetId,
            @Param("userId") String userId
    );

    @Select("""
            select exists (
              select 1
              from library_asset a
              join v_project_access pa on pa.project_id = a.project_id
              left join library_asset_file f on f.asset_id = a.id
              where pa.user_id = #{userId}
                and a.deleted_at is null
                and (a.storage_uri = #{storageUri}
                     or a.preview_uri = #{storageUri}
                     or f.storage_uri = #{storageUri})
            )
            """)
    boolean canReadStorageUri(
            @Param("userId") String userId,
            @Param("storageUri") String storageUri
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where id = #{assetId}
              and project_id = #{projectId}
              and deleted_at is null
            """)
    AssetPO findByProject(
            @Param("projectId") String projectId,
            @Param("assetId") String assetId
    );

    /** 批量按项目 + id 查未删除资产；空集合由调用方短路，绝不生成 in ()。 */
    @Select("""
            <script>
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where project_id = #{projectId}
              and deleted_at is null
              and id in
              <foreach collection="assetIds" item="assetId" open="(" separator="," close=")">#{assetId}</foreach>
            </script>
            """)
    List<AssetPO> listByProjectAndIds(
            @Param("projectId") String projectId,
            @Param("assetIds") List<String> assetIds
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from library_asset
            where type = 'video'
              and preview_uri is null
              and storage_uri is not null
              and deleted_at is null
            order by created_at asc
            limit #{limit}
            """)
    List<AssetPO> listVideoMissingPreview(@Param("limit") int limit);

    /**
     * 门户工程卡封面：一条 SQL 取回所有工程的最新图片类资产及其可投递文件。
     * distinct on (project_id) + 排序：最新资产优先，preview 文件优先于原图。
     * projectIdsCsv 由调用方用工程 id 拼接（id 为系统生成，不含逗号）。
     */
    @Select("""
            select distinct on (a.project_id)
                   a.project_id as "projectId", a.id as "assetId", f.id as "fileId",
                   a.owner_user_id as "ownerUserId"
            from library_asset a
            join library_asset_file f on f.asset_id = a.id
            where a.project_id = any(string_to_array(#{projectIdsCsv}, ',')::text[])
              and a.status = 'active'
              and a.deleted_at is null
              and (a.type in ('reference_image', 'character', 'scene', 'prop', 'costume')
                   or (a.type = 'video' and f.kind = 'preview'))
              and exists (select 1 from v_project_access pa
                          where pa.project_id = a.project_id and pa.user_id = #{ownerUserId})
            order by a.project_id, a.updated_at desc,
                     case when f.kind = 'preview' then 0 else 1 end, f.created_at asc
            """)
    List<Map<String, Object>> listLatestImageCovers(
            @Param("projectIdsCsv") String projectIdsCsv,
            @Param("ownerUserId") String ownerUserId
    );

    @Update("""
            update library_asset
            set preview_uri = #{previewUri},
                updated_at = #{updatedAt}
            where id = #{assetId}
              and preview_uri is null
            """)
    int updatePreviewUriIfAbsent(
            @Param("assetId") String assetId,
            @Param("previewUri") String previewUri,
            @Param("updatedAt") Instant updatedAt
    );

    @Insert("""
            insert into library_asset (
                id, project_id, owner_user_id, type, name, status, tags, metadata,
                storage_uri, preview_uri, deleted_at, created_at, updated_at
            )
            values (
                #{id}, #{projectId}, #{ownerUserId}, #{type}, #{name}, #{status},
                cast(#{tags} as jsonb), cast(#{metadata} as jsonb),
                #{storageUri}, #{previewUri}, #{deletedAt}, #{createdAt}, #{updatedAt}
            )
            """)
    int insert(AssetPO asset);

    @Update("""
            update library_asset
            set name = #{name},
                status = #{status},
                tags = cast(#{tags} as jsonb),
                metadata = cast(#{metadata} as jsonb),
                storage_uri = #{storageUri},
                preview_uri = #{previewUri},
                updated_at = #{updatedAt}
            where id = #{id}
              and project_id = #{projectId}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            """)
    int updateOwned(AssetPO asset);

    @Update("""
            update library_asset
            set deleted_at = #{deletedAt},
                updated_at = #{updatedAt}
            where id = #{assetId}
              and project_id = #{projectId}
              and exists (select 1 from v_project_access a
                          where a.project_id = library_asset.project_id
                            and a.user_id = #{ownerUserId}
                            and a.role in ('owner', 'editor'))
              and deleted_at is null
            """)
    int softDeleteOwned(
            @Param("projectId") String projectId,
            @Param("assetId") String assetId,
            @Param("ownerUserId") String ownerUserId,
            @Param("deletedAt") Instant deletedAt,
            @Param("updatedAt") Instant updatedAt
    );
}
