package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.EmailVerificationEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;

@Mapper
public interface IEmailVerificationDao {

    @Select("""
            select id, user_id, email, token_hash, expires_at, used_at, created_at
            from identity_email_verification
            where token_hash = #{tokenHash}
              and used_at is null
              and expires_at > #{now}
            """)
    EmailVerificationEntity findValid(@Param("tokenHash") String tokenHash, @Param("now") Instant now);

    @Insert("""
            insert into identity_email_verification (id, user_id, email, token_hash, expires_at, used_at, created_at)
            values (#{id}, #{userId}, #{email}, #{tokenHash}, #{expiresAt}, #{usedAt}, #{createdAt})
            """)
    int insert(EmailVerificationEntity verification);

    @Update("""
            update identity_email_verification
            set used_at = #{usedAt}
            where id = #{id}
              and used_at is null
            """)
    int markUsed(@Param("id") String id, @Param("usedAt") Instant usedAt);
}
