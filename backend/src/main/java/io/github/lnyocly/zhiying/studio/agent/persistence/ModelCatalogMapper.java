package io.github.lnyocly.zhiying.studio.agent.persistence;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface ModelCatalogMapper {

    @Select("""
            <script>
            select id, modality, provider_id as "providerId", protocol, display_name as "displayName",
                   context_window_tokens as "contextWindowTokens", supports_vision as "supportsVision",
                   supports_tools as "supportsTools", enabled, metadata_json as "metadataJson",
                   credit_cost as "creditCost", min_model_tier as "minModelTier"
            from zy_model_catalog
            where enabled = true
            <if test="modality != null and modality != ''">
              and modality = #{modality}
            </if>
            order by modality, id
            </script>
            """)
    List<Map<String, Object>> listEnabled(@Param("modality") String modality);

    @Select("""
            select id, modality, provider_id as "providerId", protocol, display_name as "displayName",
                   context_window_tokens as "contextWindowTokens", supports_vision as "supportsVision",
                   supports_tools as "supportsTools", enabled, metadata_json as "metadataJson",
                   credit_cost as "creditCost", min_model_tier as "minModelTier"
            from zy_model_catalog
            where id = #{id}
            """)
    Map<String, Object> findById(@Param("id") String id);
}
