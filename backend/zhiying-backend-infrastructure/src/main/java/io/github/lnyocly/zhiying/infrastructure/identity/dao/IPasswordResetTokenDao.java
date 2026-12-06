package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;

@Mapper
public interface IPasswordResetTokenDao {

    @Select("""
            select id, user_id, token_hash, expires_at, used_at, created_at
            from identity_password_reset
            where token_hash = #{tokenHash}
              and used_at is null
              and expires_at > #{now}
            """)
    PasswordResetTokenEntity findValid(@Param("tokenHash") String tokenHash, @Param("now") Instant now);

    @Insert("""
            insert into identity_password_reset (id, user_id, token_hash, expires_at, used_at, created_at)
            values (#{id}, #{userId}, #{tokenHash}, #{expiresAt}, #{usedAt}, #{createdAt})
            """)
    int insert(PasswordResetTokenEntity token);

    @Update("""
            update identity_password_reset
            set used_at = #{usedAt}
            where id = #{id}
              and used_at is null
            """)
    int markUsed(@Param("id") String id, @Param("usedAt") Instant usedAt);

    @Update("""
            update identity_password_reset
            set used_at = #{usedAt}
            where user_id = #{userId}
              and used_at is null
            """)
    int revokeAllByUser(@Param("userId") String userId, @Param("usedAt") Instant usedAt);
}
