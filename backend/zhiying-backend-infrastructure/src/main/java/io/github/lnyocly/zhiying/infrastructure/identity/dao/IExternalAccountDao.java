package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IExternalAccountDao {

    String COLUMNS = """
            id, provider_id, issuer, subject, user_id, email, email_verified, linked_at, last_login_at
            """;

    @Select("select " + COLUMNS + " from identity_external_account where issuer = #{issuer} and subject = #{subject}")
    ExternalAccountEntity findByIssuerAndSubject(@Param("issuer") String issuer, @Param("subject") String subject);

    @Select("select " + COLUMNS + " from identity_external_account where user_id = #{userId} and issuer = #{issuer}")
    ExternalAccountEntity findByUserIdAndIssuer(@Param("userId") String userId, @Param("issuer") String issuer);

    @Select("select " + COLUMNS + " from identity_external_account where user_id = #{userId} order by linked_at")
    List<ExternalAccountEntity> findByUserId(@Param("userId") String userId);

    @Select("select count(*) from identity_external_account where user_id = #{userId} and issuer <> #{issuer}")
    long countByUserIdAndIssuerNot(@Param("userId") String userId, @Param("issuer") String issuer);

    @Select("select count(*) from identity_external_account where provider_id = #{providerId}")
    long countByProviderId(@Param("providerId") String providerId);

    @Insert("""
            insert into identity_external_account
                (id, provider_id, issuer, subject, user_id, email, email_verified, linked_at, last_login_at)
            values
                (#{id}, #{providerId}, #{issuer}, #{subject}, #{userId}, #{email}, #{emailVerified}, #{linkedAt}, #{lastLoginAt})
            """)
    int insert(ExternalAccountEntity account);

    @Update("""
            update identity_external_account
            set email = #{email},
                email_verified = #{emailVerified},
                last_login_at = #{lastLoginAt}
            where id = #{id}
            """)
    int updateObservation(@Param("id") String id, @Param("email") String email,
                          @Param("emailVerified") boolean emailVerified, @Param("lastLoginAt") Instant lastLoginAt);

    @Delete("delete from identity_external_account where id = #{id}")
    int deleteById(@Param("id") String id);
}
