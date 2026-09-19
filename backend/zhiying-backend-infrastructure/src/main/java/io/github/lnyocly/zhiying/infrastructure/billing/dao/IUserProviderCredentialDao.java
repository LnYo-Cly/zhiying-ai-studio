package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IUserProviderCredentialDao {

    String COLUMNS = """
            credential_id as credentialId, owner_user_id as ownerUserId, platform_code as platformCode,
            base_url as baseUrl, secret_ciphertext as secretCiphertext, secret_last4 as secretLast4,
            enabled, created_at as createdAt, updated_at as updatedAt
            """;

    @Select("select " + COLUMNS + " from ai_user_credential where owner_user_id = #{ownerUserId} order by platform_code")
    List<UserProviderCredentialPO> listByOwner(@Param("ownerUserId") String ownerUserId);

    @Select("select " + COLUMNS + " from ai_user_credential where owner_user_id = #{ownerUserId} and platform_code = #{platformCode}")
    UserProviderCredentialPO find(@Param("ownerUserId") String ownerUserId, @Param("platformCode") String platformCode);

    @Select("select " + COLUMNS + " from ai_user_credential where owner_user_id = #{ownerUserId} and enabled")
    List<UserProviderCredentialPO> listEnabledByOwner(@Param("ownerUserId") String ownerUserId);

    @Insert("""
            insert into ai_user_credential(
              credential_id, owner_user_id, platform_code, base_url, secret_ciphertext, secret_last4,
              enabled, created_at, updated_at
            ) values (
              #{credentialId}, #{ownerUserId}, #{platformCode}, #{baseUrl}, #{secretCiphertext}, #{secretLast4},
              #{enabled}, #{createdAt}, #{updatedAt}
            )
            on conflict (owner_user_id, platform_code) do update set
              base_url = excluded.base_url,
              secret_ciphertext = excluded.secret_ciphertext,
              secret_last4 = excluded.secret_last4,
              enabled = excluded.enabled,
              updated_at = excluded.updated_at
            """)
    int upsert(UserProviderCredentialPO entity);

    @Delete("delete from ai_user_credential where owner_user_id = #{ownerUserId} and platform_code = #{platformCode}")
    int delete(@Param("ownerUserId") String ownerUserId, @Param("platformCode") String platformCode);
}
