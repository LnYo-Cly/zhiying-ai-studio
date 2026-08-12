package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IFeatureFlagDao {

    @Select("select enabled from operations_feature_flag where key = #{key}")
    Boolean findEnabled(@Param("key") String key);
}
