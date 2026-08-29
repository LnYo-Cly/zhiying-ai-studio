package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface IShareColumnDao {

    @Update("""
            update studio_project set share_token = #{token}, share_enabled = #{enabled}, updated_at = now()
            where id = #{projectId}
            """)
    int updateShare(@Param("projectId") String projectId, @Param("token") String token, @Param("enabled") boolean enabled);

    @Select("select share_enabled from studio_project where id = #{projectId}")
    Boolean isEnabled(@Param("projectId") String projectId);

    @Select("select share_token from studio_project where id = #{projectId} and share_enabled")
    String tokenOf(@Param("projectId") String projectId);
}
