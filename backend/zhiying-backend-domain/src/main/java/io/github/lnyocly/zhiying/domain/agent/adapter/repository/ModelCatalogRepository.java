package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import java.util.List;
import java.util.Map;
import java.time.Instant;

public interface ModelCatalogRepository {
    List<Map<String, Object>> listEnabled(String modality);
    Map<String, Object> findById(String id);

    /** modelId → 该模型全部 enabled 路由渠道的平台码集；无路由的模型不在结果中。 */
    default Map<String, java.util.Set<String>> enabledRoutePlatformCodes() {
        return Map.of();
    }

    default Map<String, Object> findById(String id, String operation) {
        return findById(id);
    }

    /** 原始 metadata_json 文本——findById/listEnabled 返回的是能力聚合视图，承载不了 defaultResolution 这类目录级默认。 */
    default String findMetadataJson(String id) {
        return null;
    }

    default List<ModelDefinition> listAllDefinitions() {
        return List.of();
    }

    default int upsertModel(ModelDefinition model, Instant now) {
        return 0;
    }

    default List<ModelRoute> listRoutes(String modelId) {
        return List.of();
    }

    default int upsertRoute(ModelRoute route, Instant now) {
        return 0;
    }

    default List<ModelCapability> listCapabilities(String modelId) {
        return List.of();
    }

    default int upsertCapability(ModelCapability capability, Instant now) {
        return 0;
    }

    record ModelDefinition(
            String id,
            String modality,
            String providerInstanceId,
            String protocol,
            String displayName,
            Integer contextWindowTokens,
            boolean supportsVision,
            boolean supportsTools,
            boolean enabled,
            String metadataJson,
            int creditCost,
            String minModelTier
    ) {
    }

    record ModelRoute(
            String routeId,
            String modelId,
            String providerInstanceId,
            String credentialId,
            String modality,
            String operation,
            int priority,
            boolean enabled,
            String metadataJson
    ) {
    }

    record ModelCapability(
            String capabilityId,
            String modelId,
            String operation,
            String referenceSlot,
            String generationType,
            String parameterSchema,
            boolean enabled
    ) {
    }
}
