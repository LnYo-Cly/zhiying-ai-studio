package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Map;
import java.time.Instant;

@Repository
public class ModelCatalogRepositoryAdapter implements ModelCatalogRepository {
    private final IModelCatalogDao dao;
    public ModelCatalogRepositoryAdapter(IModelCatalogDao dao) { this.dao = dao; }
    public List<Map<String, Object>> listEnabled(String modality) { return dao.listEnabled(modality); }
    public Map<String, Object> findById(String id) { return dao.findById(id); }
    public Map<String, Object> findById(String id, String operation) { return dao.findByIdAndOperation(id, operation); }
    public Map<String, java.util.Set<String>> enabledRoutePlatformCodes() {
        Map<String, java.util.Set<String>> result = new java.util.HashMap<>();
        for (Map<String, Object> row : dao.listEnabledRoutePlatforms()) {
            Object modelId = row.get("modelId");
            Object platformCode = row.get("platformCode");
            if (modelId == null || platformCode == null) continue;
            result.computeIfAbsent(String.valueOf(modelId), key -> new java.util.HashSet<>())
                    .add(String.valueOf(platformCode));
        }
        return result;
    }
    public String findMetadataJson(String id) { return dao.findMetadataJson(id); }
    public List<ModelDefinition> listAllDefinitions() {
        return dao.listAllDefinitions().stream().map(ModelCatalogRepositoryAdapter::toModel).toList();
    }
    public int upsertModel(ModelDefinition model, Instant now) { return dao.upsertModel(model, now); }
    public List<ModelRoute> listRoutes(String modelId) {
        return dao.listRoutes(modelId).stream().map(ModelCatalogRepositoryAdapter::toRoute).toList();
    }
    public int upsertRoute(ModelRoute route, Instant now) { return dao.upsertRoute(route, now); }
    public List<ModelCapability> listCapabilities(String modelId) {
        return dao.listCapabilities(modelId).stream().map(ModelCatalogRepositoryAdapter::toCapability).toList();
    }
    public int upsertCapability(ModelCapability capability, Instant now) { return dao.upsertCapability(capability, now); }

    private static ModelDefinition toModel(Map<String, Object> row) {
        return new ModelDefinition(string(row, "id"), string(row, "modality"), string(row, "providerInstanceId"),
                string(row, "protocol"), string(row, "displayName"), integer(row, "contextWindowTokens"),
                bool(row, "supportsVision"), bool(row, "supportsTools"), bool(row, "enabled"),
                string(row, "metadataJson"), integer(row, "creditCost", 0), string(row, "minModelTier"));
    }

    private static ModelRoute toRoute(Map<String, Object> row) {
        return new ModelRoute(string(row, "routeId"), string(row, "modelId"), string(row, "providerInstanceId"),
                string(row, "credentialId"), string(row, "modality"), string(row, "operation"),
                integer(row, "priority", 0), bool(row, "enabled"), string(row, "metadataJson"));
    }

    private static ModelCapability toCapability(Map<String, Object> row) {
        return new ModelCapability(string(row, "capabilityId"), string(row, "modelId"), string(row, "operation"),
                string(row, "referenceSlot"), string(row, "generationType"), string(row, "parameterSchema"),
                bool(row, "enabled"));
    }

    private static String string(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value == null ? null : String.valueOf(value);
    }

    private static int integer(Map<String, Object> row, String key) { return integer(row, key, 0); }

    private static int integer(Map<String, Object> row, String key, int fallback) {
        return row.get(key) instanceof Number value ? value.intValue() : fallback;
    }

    private static boolean bool(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value instanceof Boolean bool ? bool : Boolean.parseBoolean(String.valueOf(value));
    }
}
