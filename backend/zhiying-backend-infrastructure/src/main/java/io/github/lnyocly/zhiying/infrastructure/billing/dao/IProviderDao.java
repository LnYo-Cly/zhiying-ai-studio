package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IProviderDao {

    @Select("select p.id, platform.platform_code as \"platformCode\", p.display_name as \"displayName\", p.base_url as \"baseUrl\", " +
            "c.credential_id as \"credentialId\", c.secret_ciphertext as \"apiKeyCipher\", " +
            "(select count(*) from ai_provider_credential allc where allc.provider_instance_id = p.id) as \"credentialCount\", " +
            "p.enabled, p.sort_order as \"sortOrder\", p.created_at as \"createdAt\", p.updated_at as \"updatedAt\" " +
            "from ai_provider_instance p join ai_platform platform on platform.id = p.platform_id left join lateral (select credential_id, secret_ciphertext from ai_provider_credential " +
            "where provider_instance_id = p.id and enabled = true order by sort_order, credential_id limit 1) c on true " +
            "where p.enabled = true order by p.sort_order, p.id")
    List<ProviderPO> listEnabled();

    @Select("select p.id, platform.platform_code as \"platformCode\", p.display_name as \"displayName\", p.base_url as \"baseUrl\", " +
            "c.credential_id as \"credentialId\", c.secret_ciphertext as \"apiKeyCipher\", " +
            "(select count(*) from ai_provider_credential allc where allc.provider_instance_id = p.id) as \"credentialCount\", " +
            "p.enabled, p.sort_order as \"sortOrder\", p.created_at as \"createdAt\", p.updated_at as \"updatedAt\" " +
            "from ai_provider_instance p join ai_platform platform on platform.id = p.platform_id left join lateral (select credential_id, secret_ciphertext from ai_provider_credential " +
            "where provider_instance_id = p.id and enabled = true order by sort_order, credential_id limit 1) c on true " +
            "order by p.sort_order, p.id")
    List<ProviderPO> listAll();

    @Select("select p.id, platform.platform_code as \"platformCode\", p.display_name as \"displayName\", p.base_url as \"baseUrl\", " +
            "c.credential_id as \"credentialId\", c.secret_ciphertext as \"apiKeyCipher\", " +
            "(select count(*) from ai_provider_credential allc where allc.provider_instance_id = p.id) as \"credentialCount\", " +
            "p.enabled, p.sort_order as \"sortOrder\", p.created_at as \"createdAt\", p.updated_at as \"updatedAt\" " +
            "from ai_provider_instance p join ai_platform platform on platform.id = p.platform_id left join lateral (select credential_id, secret_ciphertext from ai_provider_credential " +
            "where provider_instance_id = p.id and enabled = true order by sort_order, credential_id limit 1) c on true " +
            "where p.id = #{id}")
    ProviderPO findById(@Param("id") String id);

    @Insert("insert into ai_provider_instance (id, platform_id, display_name, base_url, channel_name, enabled, sort_order, created_at, updated_at) " +
            "select #{id}, platform.id, #{displayName}, #{baseUrl}, #{channelName}, #{enabled}, #{sortOrder}, #{now}, #{now} " +
            "from ai_platform platform where platform.platform_code = #{platformCode} " +
            "on conflict (id) do update set platform_id = excluded.platform_id, " +
            "display_name = excluded.display_name, base_url = excluded.base_url, channel_name = excluded.channel_name, enabled = excluded.enabled, " +
            "sort_order = excluded.sort_order, updated_at = excluded.updated_at")
    int upsert(@Param("id") String id, @Param("platformCode") String platformCode,
               @Param("displayName") String displayName, @Param("baseUrl") String baseUrl,
               @Param("enabled") boolean enabled, @Param("sortOrder") int sortOrder,
               @Param("channelName") String channelName, @Param("now") Instant now);

    @Insert("insert into ai_provider_credential (credential_id, provider_instance_id, credential_name, purpose, secret_ciphertext, enabled, sort_order, created_at, updated_at) " +
            "values (left('cred_' || md5(#{providerInstanceId} || ':' || #{credentialName}), 64), #{providerInstanceId}, #{credentialName}, #{purpose}, #{secretCiphertext}, #{enabled}, #{sortOrder}, #{now}, #{now}) " +
            "on conflict (provider_instance_id, credential_name) do update set purpose = excluded.purpose, secret_ciphertext = excluded.secret_ciphertext, " +
            "enabled = excluded.enabled, sort_order = excluded.sort_order, updated_at = excluded.updated_at")
    int upsertCredential(@Param("providerInstanceId") String providerInstanceId,
                         @Param("credentialName") String credentialName,
                         @Param("purpose") String purpose,
                         @Param("secretCiphertext") String secretCiphertext,
                         @Param("enabled") boolean enabled,
                         @Param("sortOrder") int sortOrder,
                         @Param("now") Instant now);

    @Delete("delete from ai_provider_instance where id = #{id}")
    int deleteById(@Param("id") String id);

    @Select("select p.id, platform.platform_code as \"platformCode\", p.base_url as \"baseUrl\", " +
            "c.credential_id as \"credentialId\", c.secret_ciphertext as \"apiKeyCipher\", " +
            "p.enabled, p.sort_order as \"sortOrder\" from ai_model_route r " +
            "join ai_provider_instance p on p.id = r.provider_instance_id " +
            "join ai_platform platform on platform.id = p.platform_id " +
            "left join ai_provider_credential c on c.enabled = true " +
            "and (c.credential_id = r.credential_id or (r.credential_id is null and c.provider_instance_id = p.id)) " +
            "where r.model_id = #{modelId} and r.modality = #{modality} and r.operation = #{operation} " +
            "and r.enabled = true and p.enabled = true " +
            "and (c.purpose = #{credentialPurpose} or c.purpose = 'general') " +
            "order by case when c.purpose = #{credentialPurpose} then 0 else 1 end, " +
            "r.priority, c.sort_order, r.route_id")
    List<ProviderPO> findRoutes(@Param("modelId") String modelId, @Param("modality") String modality,
                                @Param("operation") String operation, @Param("credentialPurpose") String credentialPurpose);
}
