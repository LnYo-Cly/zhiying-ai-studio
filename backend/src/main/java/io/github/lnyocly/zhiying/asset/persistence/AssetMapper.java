package io.github.lnyocly.zhiying.asset.persistence;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface AssetMapper {

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from zy_assets
            where project_id = #{projectId}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            order by updated_at desc
            """)
    List<AssetEntity> listByProject(
            @Param("projectId") String projectId,
            @Param("ownerUserId") String ownerUserId
    );

    @Select("""
            select id, project_id, owner_user_id, type, name, status, tags, metadata,
                   storage_uri, preview_uri, deleted_at, created_at, updated_at
            from zy_assets
            where id = #{assetId}
              and project_id = #{projectId}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            """)
    AssetEntity findOwned(
            @Param("projectId") String projectId,
            @Param("assetId") String assetId,
            @Param("ownerUserId") String ownerUserId
    );

    @Insert("""
            insert into zy_assets (
                id, project_id, owner_user_id, type, name, status, tags, metadata,
                storage_uri, preview_uri, deleted_at, created_at, updated_at
            )
            values (
                #{id}, #{projectId}, #{ownerUserId}, #{type}, #{name}, #{status},
                cast(#{tags} as jsonb), cast(#{metadata} as jsonb),
                #{storageUri}, #{previewUri}, #{deletedAt}, #{createdAt}, #{updatedAt}
            )
            """)
    int insert(AssetEntity asset);

    @Update("""
            update zy_assets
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
    int updateOwned(AssetEntity asset);

    @Update("""
            update zy_assets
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
