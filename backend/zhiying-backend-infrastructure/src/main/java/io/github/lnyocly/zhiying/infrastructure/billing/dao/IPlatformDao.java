package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.PlatformPO;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IPlatformDao {

    String COLUMNS = """
            id, platform_code as platformCode, display_name as displayName,
            protocol, enabled
            """;

    @Select("select " + COLUMNS + " from ai_platform where enabled order by display_name")
    List<PlatformPO> listEnabled();

    @Select("select " + COLUMNS + " from ai_platform where platform_code = #{platformCode}")
    PlatformPO findByCode(@Param("platformCode") String platformCode);
}
