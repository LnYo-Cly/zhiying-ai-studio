package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface IModelCatalogDao {

    @Select("""
            <script>
            select m.id, m.modality, m.provider_instance_id as "providerId", m.protocol,
                   m.display_name as "displayName", m.context_window_tokens as "contextWindowTokens",
                   m.supports_vision as "supportsVision", m.supports_tools as "supportsTools", m.enabled,
                   coalesce((select jsonb_build_object(
                       'supportedOperations', coalesce((select jsonb_agg(distinct c1.operation) from ai_model_capability c1 where c1.model_id = m.id and c1.enabled), '[]'::jsonb),
                       'supportedReferenceSlots', coalesce((select jsonb_agg(distinct c2.reference_slot) from ai_model_capability c2 where c2.model_id = m.id and c2.enabled and c2.reference_slot is not null), '[]'::jsonb),
                       'supportedGenerationTypes', coalesce((select jsonb_agg(distinct c3.generation_type) from ai_model_capability c3 where c3.model_id = m.id and c3.enabled and c3.generation_type is not null), '[]'::jsonb)
                   ) from ai_model_capability c where c.model_id = m.id and c.enabled limit 1), m.metadata_json) as "metadataJson",
                    coalesce((select p.credits from ai_model_pricing p where p.model_id = m.id and p.operation = 'generate' and p.enabled and p.effective_from &lt;= now() and (p.effective_to is null or p.effective_to &gt; now()) order by p.effective_from desc, p.pricing_id limit 1), m.credit_cost) as "creditCost",
                   m.min_model_tier as "minModelTier"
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
                   coalesce((select jsonb_build_object(
                       'supportedOperations', coalesce((select jsonb_agg(distinct c1.operation) from ai_model_capability c1 where c1.model_id = m.id and c1.enabled), '[]'::jsonb),
                       'supportedReferenceSlots', coalesce((select jsonb_agg(distinct c2.reference_slot) from ai_model_capability c2 where c2.model_id = m.id and c2.enabled and c2.reference_slot is not null), '[]'::jsonb),
                       'supportedGenerationTypes', coalesce((select jsonb_agg(distinct c3.generation_type) from ai_model_capability c3 where c3.model_id = m.id and c3.enabled and c3.generation_type is not null), '[]'::jsonb)
                   ) from ai_model_capability c where c.model_id = m.id and c.enabled limit 1), m.metadata_json) as "metadataJson",
                    coalesce((select p.credits from ai_model_pricing p where p.model_id = m.id and p.operation = #{operation} and p.enabled and p.effective_from <= now() and (p.effective_to is null or p.effective_to > now()) order by p.effective_from desc, p.pricing_id limit 1), m.credit_cost) as "creditCost",
                   m.min_model_tier as "minModelTier"
            from ai_model_catalog m
            where m.id = #{id}
            """)
    Map<String, Object> findByIdAndOperation(@Param("id") String id, @Param("operation") String operation);

    default Map<String, Object> findById(String id) {
        return findByIdAndOperation(id, "generate");
    }
}
