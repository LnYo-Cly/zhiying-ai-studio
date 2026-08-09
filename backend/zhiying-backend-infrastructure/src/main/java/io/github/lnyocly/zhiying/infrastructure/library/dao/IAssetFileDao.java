package io.github.lnyocly.zhiying.infrastructure.library.dao;

import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetFilePO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IAssetFileDao {

    @Select("""
            select id, asset_id, kind, storage_uri, checksum_sha256, size_bytes,
                   original_filename, content_type, created_at
            from library_asset_file
            where asset_id = #{assetId}
            order by created_at asc
            """)
    List<AssetFilePO> listByAsset(@Param("assetId") String assetId);

    @Select("""
            select id, asset_id, kind, storage_uri, checksum_sha256, size_bytes,
                   original_filename, content_type, created_at
            from library_asset_file
            where asset_id = #{assetId}
              and id = #{fileId}
            """)
    AssetFilePO findById(@Param("assetId") String assetId, @Param("fileId") String fileId);

    @Insert("""
            insert into library_asset_file (
                id, asset_id, kind, storage_uri, checksum_sha256, size_bytes,
                original_filename, content_type, created_at
            )
            values (
                #{id}, #{assetId}, #{kind}, #{storageUri}, #{checksumSha256}, #{sizeBytes},
                #{originalFilename}, #{contentType}, #{createdAt}
            )
            """)
    int insert(AssetFilePO file);
}
