package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IUserDao {

    @Select("""
            select id, email, email_normalized, display_name, status, role, created_at, updated_at
            from identity_user
            where id = #{id}
            """)
    UserEntity findById(@Param("id") String id);

    @Select("""
            select id, email, email_normalized, display_name, status, role, created_at, updated_at
            from identity_user
            where email_normalized = #{emailNormalized}
            """)
    UserEntity findByEmailNormalized(@Param("emailNormalized") String emailNormalized);

    @Select("select role from identity_user where id = #{id}")
    String findRoleById(@Param("id") String id);

    @Select("select id from identity_user where status = 'active'")
    List<String> listActiveIds();

    @Select("""
            select id, email, email_normalized, display_name, status, role, created_at, updated_at
            from identity_user
            order by created_at desc
            """)
    List<UserEntity> findAll();

    @Insert("""
            insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at)
            values (#{id}, #{email}, #{emailNormalized}, #{displayName}, #{status}, #{createdAt}, #{updatedAt})
            """)
    int insert(UserEntity user);

    @Update("""
            update identity_user
            set status = #{status},
                updated_at = #{updatedAt}
            where id = #{id}
            """)
    int updateStatus(@Param("id") String id, @Param("status") String status, @Param("updatedAt") Instant updatedAt);

    @Update("""
            update identity_user
            set role = #{role},
                updated_at = #{updatedAt}
            where id = #{id}
            """)
    int updateRole(@Param("id") String id, @Param("role") String role, @Param("updatedAt") Instant updatedAt);
}
