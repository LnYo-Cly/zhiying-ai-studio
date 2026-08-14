package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.PermissionEntity;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IRolePermissionDao {

    @Select("select permission_code from sys_role_permission where role = #{role} order by permission_code")
    List<String> findCodesByRole(@Param("role") String role);

    @Select("""
            select permission_code, name, module, description
            from sys_permission
            order by module, permission_code
            """)
    List<PermissionEntity> findAll();

    @Delete("delete from sys_role_permission where role = #{role}")
    int deleteByRole(@Param("role") String role);

    @Insert("insert into sys_role_permission (role, permission_code) values (#{role}, #{code})")
    int insert(@Param("role") String role, @Param("code") String code);
}
