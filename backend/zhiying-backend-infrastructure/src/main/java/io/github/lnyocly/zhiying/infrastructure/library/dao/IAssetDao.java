package io.github.lnyocly.zhiying.infrastructure.library.dao;

import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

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
              and owner_user_id = #{ownerUserId}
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
