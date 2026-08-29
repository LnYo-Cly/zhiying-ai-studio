package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import org.apache.ibatis.annotations.*;
import java.util.List;
import java.util.Map;

@Mapper
public interface IProviderRouteDao {

    @Select("""
            select r.route_id as "routeId", r.model_id as "modelId", r.modality, r.operation,
                   r.provider_instance_id as "providerInstanceId", r.credential_id as "credentialId",
                   r.priority, coalesce(r.weight, 1) as "weight", r.enabled,
                   p.channel_name as "channelName", p.display_name as "providerDisplayName"
              from ai_model_route r
              left join ai_provider_instance p on p.id = r.provider_instance_id
             where r.model_id = #{modelId}
             order by r.priority, r.route_id
            """)
    List<Map<String, Object>> listByModel(@Param("modelId") String modelId);

    @Insert("""
            insert into ai_model_route (route_id, model_id, provider_instance_id, credential_id,
                                        modality, operation, priority, weight, enabled, created_at, updated_at)
            values (#{routeId}, #{modelId}, #{providerInstanceId}, #{credentialId},
                    #{modality}, #{operation}, #{priority}, #{weight}, #{enabled}, now(), now())
            """)
    int insert(@Param("routeId") String routeId, @Param("modelId") String modelId,
               @Param("providerInstanceId") String providerInstanceId, @Param("credentialId") String credentialId,
               @Param("modality") String modality, @Param("operation") String operation,
               @Param("priority") int priority, @Param("weight") int weight, @Param("enabled") boolean enabled);

    @Delete("delete from ai_model_route where route_id = #{routeId} and model_id = #{modelId}")
    int delete(@Param("modelId") String modelId, @Param("routeId") String routeId);
}
