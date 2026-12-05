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
            select id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes,
                   original_filename, content_type, created_at
            from library_asset_file
            where asset_id = #{assetId}
            order by created_at asc
            """)
    List<AssetFilePO> listByAsset(@Param("assetId") String assetId);

    /** 批量按资产 id 查文件，保持单资产 created_at 正序；空集合由调用方短路，绝不生成 in ()。 */
    @Select("""
            <script>
            select id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes,
                   original_filename, content_type, created_at
            from library_asset_file
            where asset_id in
              <foreach collection="assetIds" item="assetId" open="(" separator="," close=")">#{assetId}</foreach>
            order by asset_id asc, created_at asc
            </script>
            """)
    List<AssetFilePO> listByAssets(@Param("assetIds") List<String> assetIds);

    @Select("""
            select id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes,
                   original_filename, content_type, created_at
            from library_asset_file
            where asset_id = #{assetId}
              and id = #{fileId}
            """)
    AssetFilePO findById(@Param("assetId") String assetId, @Param("fileId") String fileId);

    @Select("""
            select count(*)
            from library_asset_file f
            join library_asset a on a.id = f.asset_id
            where f.object_hash = #{objectHash}
              and a.deleted_at is null
            """)
    long countLiveReferences(@Param("objectHash") String objectHash);

    @Insert("""
            insert into library_asset_file (
                id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes,
                original_filename, content_type, created_at
            )
            values (
                #{id}, #{assetId}, #{kind}, #{storageUri}, #{checksumSha256}, #{objectHash}, #{sizeBytes},
                #{originalFilename}, #{contentType}, #{createdAt}
            )
            """)
    int insert(AssetFilePO file);
}
