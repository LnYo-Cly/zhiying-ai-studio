package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IProviderDao {

    @Select("select id, display_name as \"displayName\", base_url as \"baseUrl\", " +
            "api_key_cipher as \"apiKeyCipher\", enabled, sort_order as \"sortOrder\", " +
            "created_at as \"createdAt\", updated_at as \"updatedAt\" " +
            "from zy_provider where enabled = true order by sort_order, id")
    List<ProviderPO> listEnabled();

    @Select("select id, display_name as \"displayName\", base_url as \"baseUrl\", " +
            "api_key_cipher as \"apiKeyCipher\", enabled, sort_order as \"sortOrder\", " +
            "created_at as \"createdAt\", updated_at as \"updatedAt\" " +
            "from zy_provider order by sort_order, id")
    List<ProviderPO> listAll();

    @Select("select id, display_name as \"displayName\", base_url as \"baseUrl\", " +
            "api_key_cipher as \"apiKeyCipher\", enabled, sort_order as \"sortOrder\", " +
            "created_at as \"createdAt\", updated_at as \"updatedAt\" " +
            "from zy_provider where id = #{id}")
    ProviderPO findById(@Param("id") String id);

    @Insert("insert into zy_provider (id, display_name, base_url, api_key_cipher, enabled, sort_order, created_at, updated_at) " +
            "values (#{id}, #{displayName}, #{baseUrl}, #{apiKeyCipher}, #{enabled}, #{sortOrder}, #{now}, #{now}) " +
            "on conflict (id) do update set " +
            "display_name = excluded.display_name, base_url = excluded.base_url, " +
            "api_key_cipher = excluded.api_key_cipher, enabled = excluded.enabled, " +
            "sort_order = excluded.sort_order, updated_at = excluded.updated_at")
    int upsert(@Param("id") String id, @Param("displayName") String displayName,
               @Param("baseUrl") String baseUrl, @Param("apiKeyCipher") String apiKeyCipher,
               @Param("enabled") boolean enabled, @Param("sortOrder") int sortOrder,
               @Param("now") Instant now);

    @Delete("delete from zy_provider where id = #{id}")
    int deleteById(@Param("id") String id);
}
