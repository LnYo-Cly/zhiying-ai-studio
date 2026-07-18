package io.github.lnyocly.zhiying.identity.persistence;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface UserMapper {

    @Select("""
            select id, email, email_normalized, display_name, status, created_at, updated_at
            from zy_users
            where id = #{id}
            """)
    UserEntity findById(@Param("id") String id);

    @Select("""
            select id, email, email_normalized, display_name, status, created_at, updated_at
            from zy_users
            where email_normalized = #{emailNormalized}
            """)
    UserEntity findByEmailNormalized(@Param("emailNormalized") String emailNormalized);

    @Insert("""
            insert into zy_users (id, email, email_normalized, display_name, status, created_at, updated_at)
            values (#{id}, #{email}, #{emailNormalized}, #{displayName}, #{status}, #{createdAt}, #{updatedAt})
            """)
    int insert(UserEntity user);
}
