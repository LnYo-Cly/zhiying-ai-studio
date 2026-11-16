package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface IOidcProviderDao {

    String COLUMNS = """
            id, code, display_name, issuer, client_id, client_secret_cipher, scopes, signing_algs,
            allowed_email_domains, enforce_for_domains, auto_provision, email_link_mode, default_role,
            fetch_userinfo, enabled, created_at, updated_at
            """;

    @Select("select " + COLUMNS + " from identity_oidc_provider order by code")
    List<OidcProviderEntity> findAll();

    @Select("select " + COLUMNS + " from identity_oidc_provider where enabled = true order by code")
    List<OidcProviderEntity> findEnabled();

    @Select("select " + COLUMNS + " from identity_oidc_provider where id = #{id}")
    OidcProviderEntity findById(@Param("id") String id);

    @Select("select " + COLUMNS + " from identity_oidc_provider where code = #{code}")
    OidcProviderEntity findByCode(@Param("code") String code);

    @Select("select " + COLUMNS + " from identity_oidc_provider where code = #{code} and enabled = true")
    OidcProviderEntity findEnabledByCode(@Param("code") String code);

    @Insert("""
            insert into identity_oidc_provider
                (id, code, display_name, issuer, client_id, client_secret_cipher, scopes, signing_algs,
                 allowed_email_domains, enforce_for_domains, auto_provision, email_link_mode, default_role,
                 fetch_userinfo, enabled, created_at, updated_at)
            values
                (#{id}, #{code}, #{displayName}, #{issuer}, #{clientId}, #{clientSecretCipher}, #{scopes}, #{signingAlgs},
                 #{allowedEmailDomains}, #{enforceForDomains}, #{autoProvision}, #{emailLinkMode}, #{defaultRole},
                 #{fetchUserinfo}, #{enabled}, #{createdAt}, #{updatedAt})
            """)
    int insert(OidcProviderEntity provider);

    @Update("""
            update identity_oidc_provider
            set code = #{code},
                display_name = #{displayName},
                issuer = #{issuer},
                client_id = #{clientId},
                client_secret_cipher = #{clientSecretCipher},
                scopes = #{scopes},
                signing_algs = #{signingAlgs},
                allowed_email_domains = #{allowedEmailDomains},
                enforce_for_domains = #{enforceForDomains},
                auto_provision = #{autoProvision},
                email_link_mode = #{emailLinkMode},
                default_role = #{defaultRole},
                fetch_userinfo = #{fetchUserinfo},
                enabled = #{enabled},
                updated_at = #{updatedAt}
            where id = #{id}
            """)
    int update(OidcProviderEntity provider);

    @Delete("delete from identity_oidc_provider where id = #{id}")
    int deleteById(@Param("id") String id);
}
