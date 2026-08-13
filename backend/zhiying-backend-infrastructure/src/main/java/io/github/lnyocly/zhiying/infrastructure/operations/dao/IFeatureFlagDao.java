package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IFeatureFlagDao {

    @Select("select enabled from operations_feature_flag where key = #{key}")
    Boolean findEnabled(@Param("key") String key);

    @Select("""
            select key,
                   enabled,
                   updated_by as "updatedBy",
                   created_at as "createdAt",
                   updated_at as "updatedAt"
            from operations_feature_flag
            where key = #{key}
            """)
    FeatureFlagEntity findByKey(@Param("key") String key);

    @Select("""
            select key,
                   enabled,
                   updated_by as "updatedBy",
                   created_at as "createdAt",
                   updated_at as "updatedAt"
            from operations_feature_flag
            order by key
            """)
    List<FeatureFlagEntity> listAll();

    @Insert("""
            insert into operations_feature_flag (key, enabled, scope, updated_by, created_at, updated_at)
            values (#{key}, #{enabled}, '{}'::jsonb, #{updatedBy}, #{now}, #{now})
            on conflict (key) do update set
                enabled = excluded.enabled,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """)
    int upsert(
            @Param("key") String key,
            @Param("enabled") boolean enabled,
            @Param("updatedBy") String updatedBy,
            @Param("now") Instant now
    );
}
