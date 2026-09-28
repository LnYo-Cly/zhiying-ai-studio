package io.github.lnyocly.zhiying.infrastructure.library.dao;

import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetTranscriptPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IAssetTranscriptDao {

    @Select("""
            select asset_id, model, language, duration, segments, created_at, updated_at
            from asset_transcript
            where asset_id = #{assetId}
            """)
    AssetTranscriptPO findByAsset(@Param("assetId") String assetId);

    /** 一资产一份：冲突整份覆盖（重复转写语义，created_at 保留首写）。 */
    @Insert("""
            insert into asset_transcript (
                asset_id, model, language, duration, segments, created_at, updated_at
            )
            values (
                #{assetId}, #{model}, #{language}, #{duration},
                cast(#{segments} as jsonb), #{createdAt}, #{updatedAt}
            )
            on conflict (asset_id) do update set
                model = excluded.model,
                language = excluded.language,
                duration = excluded.duration,
                segments = excluded.segments,
                updated_at = excluded.updated_at
            """)
    int upsert(AssetTranscriptPO transcript);

    @Delete("""
            delete from asset_transcript
            where asset_id = #{assetId}
            """)
    int deleteByAsset(@Param("assetId") String assetId);
}
