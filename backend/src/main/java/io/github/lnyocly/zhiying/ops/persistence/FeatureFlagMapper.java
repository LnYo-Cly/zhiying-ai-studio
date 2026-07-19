package io.github.lnyocly.zhiying.ops.persistence;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface FeatureFlagMapper {

    @Select("select enabled from zy_feature_flags where key = #{key}")
    Boolean findEnabled(@Param("key") String key);
}
