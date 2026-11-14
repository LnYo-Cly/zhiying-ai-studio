package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Insert;

import java.util.List;
import java.util.Map;

@Mapper
public interface IModelCatalogDao {

    @Select("select m.id, m.modality, m.provider_instance_id as \"providerInstanceId\", m.protocol, " +
            "m.display_name as \"displayName\", m.context_window_tokens as \"contextWindowTokens\", " +
            "m.supports_vision as \"supportsVision\", m.supports_tools as \"supportsTools\", m.enabled, " +
            "m.metadata_json::text as \"metadataJson\", m.credit_cost as \"creditCost\", " +
            "m.min_model_tier as \"minModelTier\" from ai_model_catalog m order by m.modality, m.id")
    List<Map<String, Object>> listAllDefinitions();

    @Insert("insert into ai_model_catalog " +
            "(id, modality, provider_instance_id, protocol, display_name, context_window_tokens, " +
            "supports_vision, supports_tools, enabled, metadata_json, credit_cost, min_model_tier) " +
            "select #{model.id}, #{model.modality}, #{model.providerInstanceId}, #{model.protocol}, " +
            "#{model.displayName}, #{model.contextWindowTokens}, #{model.supportsVision}, #{model.supportsTools}, " +
            "#{model.enabled}, cast(#{model.metadataJson} as jsonb), #{model.creditCost}, #{model.minModelTier} " +
            "where exists (select 1 from ai_provider_instance where id = #{model.providerInstanceId}) " +
            "on conflict (id) do update set modality = excluded.modality, " +
            "provider_instance_id = excluded.provider_instance_id, protocol = excluded.protocol, " +
            "display_name = excluded.display_name, context_window_tokens = excluded.context_window_tokens, " +
            "supports_vision = excluded.supports_vision, supports_tools = excluded.supports_tools, " +
            "enabled = excluded.enabled, metadata_json = excluded.metadata_json, " +
            "credit_cost = excluded.credit_cost, min_model_tier = excluded.min_model_tier")
    int upsertModel(@Param("model") ModelCatalogRepository.ModelDefinition model,
                    @Param("now") java.time.Instant now);

    @Select("select route_id as \"routeId\", model_id as \"modelId\", " +
            "provider_instance_id as \"providerInstanceId\", credential_id as \"credentialId\", " +
            "modality, operation, priority, enabled, metadata_json::text as \"metadataJson\" " +
            "from ai_model_route where model_id = #{modelId} order by priority, route_id")
    List<Map<String, Object>> listRoutes(@Param("modelId") String modelId);

    @Insert("insert into ai_model_route " +
            "(route_id, model_id, provider_instance_id, credential_id, modality, operation, priority, enabled, metadata_json, created_at, updated_at) " +
            "select #{route.routeId}, #{route.modelId}, #{route.providerInstanceId}, #{route.credentialId}, " +
            "#{route.modality}, #{route.operation}, #{route.priority}, #{route.enabled}, " +
            "cast(#{route.metadataJson} as jsonb), #{now}, #{now} " +
            "where exists (select 1 from ai_model_catalog where id = #{route.modelId}) " +
            "and exists (select 1 from ai_provider_instance where id = #{route.providerInstanceId}) " +
            "and (#{route.credentialId} is null or exists (select 1 from ai_provider_credential " +
            "where credential_id = #{route.credentialId} and provider_instance_id = #{route.providerInstanceId})) " +
            "on conflict (route_id) do update set model_id = excluded.model_id, " +
            "provider_instance_id = excluded.provider_instance_id, credential_id = excluded.credential_id, " +
            "modality = excluded.modality, operation = excluded.operation, priority = excluded.priority, " +
            "enabled = excluded.enabled, metadata_json = excluded.metadata_json, updated_at = excluded.updated_at")
    int upsertRoute(@Param("route") ModelCatalogRepository.ModelRoute route,
                    @Param("now") java.time.Instant now);

    @Select("select capability_id as \"capabilityId\", model_id as \"modelId\", operation, " +
            "reference_slot as \"referenceSlot\", generation_type as \"generationType\", " +
            "parameter_schema::text as \"parameterSchema\", enabled " +
            "from ai_model_capability where model_id = #{modelId} " +
            "order by operation, reference_slot nulls first, generation_type nulls first, capability_id")
    List<Map<String, Object>> listCapabilities(@Param("modelId") String modelId);

    @Insert("insert into ai_model_capability " +
            "(capability_id, model_id, operation, reference_slot, generation_type, parameter_schema, enabled, created_at, updated_at) " +
            "select #{capability.capabilityId}, #{capability.modelId}, #{capability.operation}, " +
            "#{capability.referenceSlot}, #{capability.generationType}, cast(#{capability.parameterSchema} as jsonb), " +
            "#{capability.enabled}, #{now}, #{now} " +
            "where exists (select 1 from ai_model_catalog where id = #{capability.modelId}) " +
            "on conflict (capability_id) do update set model_id = excluded.model_id, operation = excluded.operation, " +
            "reference_slot = excluded.reference_slot, generation_type = excluded.generation_type, " +
            "parameter_schema = excluded.parameter_schema, enabled = excluded.enabled, updated_at = excluded.updated_at")
    int upsertCapability(@Param("capability") ModelCatalogRepository.ModelCapability capability,
                         @Param("now") java.time.Instant now);

    @Select("""
            <script>
            select m.id, m.modality, m.provider_instance_id as "providerId", m.protocol,
                   m.display_name as "displayName", m.context_window_tokens as "contextWindowTokens",
                   m.supports_vision as "supportsVision", m.supports_tools as "supportsTools", m.enabled,
                   coalesce((select m.metadata_json || jsonb_build_object(
                       'supportedOperations', coalesce((select jsonb_agg(distinct c1.operation) from ai_model_capability c1 where c1.model_id = m.id and c1.enabled), '[]'::jsonb),
                       'supportedReferenceSlots', coalesce((select jsonb_agg(distinct c2.reference_slot) from ai_model_capability c2 where c2.model_id = m.id and c2.enabled and c2.reference_slot is not null), '[]'::jsonb),
                       'supportedGenerationTypes', coalesce((select jsonb_agg(distinct c3.generation_type) from ai_model_capability c3 where c3.model_id = m.id and c3.enabled and c3.generation_type is not null), '[]'::jsonb),
                       'parameterSchema', coalesce((select c4.parameter_schema from ai_model_capability c4 where c4.model_id = m.id and c4.enabled and c4.parameter_schema != '{}'::jsonb order by c4.operation, c4.capability_id limit 1), '{}'::jsonb)
                   ) from ai_model_capability c where c.model_id = m.id and c.enabled limit 1), m.metadata_json) as "metadataJson",
                    coalesce((select p.credits from ai_model_pricing p where p.model_id = m.id and p.operation = 'generate' and p.enabled and p.effective_from &lt;= now() and (p.effective_to is null or p.effective_to &gt; now()) order by p.effective_from desc, p.pricing_id limit 1), m.credit_cost) as "creditCost",
                   m.min_model_tier as "minModelTier",
                   (select count(distinct r.provider_instance_id) from ai_model_route r
                      join ai_provider_instance ri on ri.id = r.provider_instance_id and ri.enabled
                     where r.model_id = m.id and r.enabled) as "channelCount",
                   (select i.display_name from ai_provider_instance i where i.id = m.provider_instance_id) as "providerDisplayName"
            from ai_model_catalog m
            where m.enabled = true
            <if test="modality != null and modality != ''">
              and (m.modality = #{modality} or (#{modality} = 'text' and m.modality = 'chat'))
            </if>
            order by m.modality, m.id
            </script>
            """)
    List<Map<String, Object>> listEnabled(@Param("modality") String modality);

    @Select("""
            select m.id, m.modality, m.provider_instance_id as "providerId", m.protocol,
                   m.display_name as "displayName", m.context_window_tokens as "contextWindowTokens",
                   m.supports_vision as "supportsVision", m.supports_tools as "supportsTools", m.enabled,
                   coalesce((select m.metadata_json || jsonb_build_object(
                       'supportedOperations', coalesce((select jsonb_agg(distinct c1.operation) from ai_model_capability c1 where c1.model_id = m.id and c1.enabled), '[]'::jsonb),
                       'supportedReferenceSlots', coalesce((select jsonb_agg(distinct c2.reference_slot) from ai_model_capability c2 where c2.model_id = m.id and c2.enabled and c2.reference_slot is not null), '[]'::jsonb),
                       'supportedGenerationTypes', coalesce((select jsonb_agg(distinct c3.generation_type) from ai_model_capability c3 where c3.model_id = m.id and c3.enabled and c3.generation_type is not null), '[]'::jsonb),
                       'parameterSchema', coalesce((select c4.parameter_schema from ai_model_capability c4 where c4.model_id = m.id and c4.enabled and c4.parameter_schema != '{}'::jsonb order by c4.operation, c4.capability_id limit 1), '{}'::jsonb)
                   ) from ai_model_capability c where c.model_id = m.id and c.enabled limit 1), m.metadata_json) as "metadataJson",
                    coalesce((select p.credits from ai_model_pricing p where p.model_id = m.id and p.operation = #{operation} and p.enabled and p.effective_from <= now() and (p.effective_to is null or p.effective_to > now()) order by p.effective_from desc, p.pricing_id limit 1), m.credit_cost) as "creditCost",
                   m.min_model_tier as "minModelTier",
                   (select count(distinct r.provider_instance_id) from ai_model_route r
                      join ai_provider_instance ri on ri.id = r.provider_instance_id and ri.enabled
                     where r.model_id = m.id and r.enabled) as "channelCount",
                   (select i.display_name from ai_provider_instance i where i.id = m.provider_instance_id) as "providerDisplayName"
            from ai_model_catalog m
            where m.id = #{id}
            """)
    Map<String, Object> findByIdAndOperation(@Param("id") String id, @Param("operation") String operation);

    /**
     * 每个模型的 enabled 路由渠道覆盖的平台码（model_id → platform_code）。
     * BYOK catalogScope 判定的服务面真源：一次调用可能经手的渠道就是这些路由。
     */
    @Select("""
            select r.model_id as "modelId", pl.platform_code as "platformCode"
              from ai_model_route r
              join ai_provider_instance pi on pi.id = r.provider_instance_id
              join ai_platform pl on pl.id = pi.platform_id
             where r.enabled = true
            """)
    List<Map<String, Object>> listEnabledRoutePlatforms();

    default Map<String, Object> findById(String id) {
        return findByIdAndOperation(id, "generate");
    }

    @Select("select metadata_json::text from ai_model_catalog where id = #{id}")
    String findMetadataJson(@Param("id") String id);

    /** 上下文压缩阈值口径（Y3-PR2 §3.1）：目录缺列/未配置时由调用方回退默认值。 */
    @Select("select context_window_tokens from ai_model_catalog where id = #{id}")
    Integer findContextWindowTokens(@Param("id") String id);
}
