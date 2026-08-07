package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface IUserCredentialDao {

    @Select("""
            select user_id, password_hash, password_updated_at
            from identity_user_credential
            where user_id = #{userId}
            """)
    UserCredentialEntity findByUserId(@Param("userId") String userId);

    @Insert("""
            insert into identity_user_credential (user_id, password_hash, password_updated_at)
            values (#{userId}, #{passwordHash}, #{passwordUpdatedAt})
            """)
    int insert(UserCredentialEntity credential);
}
