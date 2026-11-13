package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCapabilityResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelDefinitionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelRouteResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCapabilityRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCatalogRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelRouteRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ReasoningCapability;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Service
public class ModelCatalogAdminCaseImpl implements IModelCatalogAdminCase {
    private static final List<String> OPERATIONS = List.of("generate", "translate", "polish", "rewrite");
    private final ModelCatalogRepository catalog;
    private final ObjectMapper json;

    public ModelCatalogAdminCaseImpl(ModelCatalogRepository catalog, ObjectMapper json) {
        this.catalog = catalog;
        this.json = json;
    }

    @Override
    public List<ModelDefinitionResponseDTO> listModels() {
        return catalog.listAllDefinitions().stream().map(this::modelResponse).toList();
    }

    @Override
    public ModelDefinitionResponseDTO saveModel(SaveModelCatalogRequestDTO request) {
        require(request != null && nonBlank(request.id()) && nonBlank(request.providerInstanceId())
                && nonBlank(request.displayName()), "模型 ID、Provider 实例和显示名称不能为空。");
        String modality = normalizeModelModality(request.modality());
        String metadata = jsonObject(request.metadataJson());
        validateReasoning(metadata);
        ModelCatalogRepository.ModelDefinition model = new ModelCatalogRepository.ModelDefinition(
                request.id().trim(), modality, request.providerInstanceId().trim(),
                blankTo(request.protocol(), "provider_native"), request.displayName().trim(),
                request.contextWindowTokens(), request.supportsVision(), request.supportsTools(), request.enabled(),
                metadata, Math.max(0, request.creditCost() == null ? 0 : request.creditCost()),
                blankTo(request.minModelTier(), "free"));
        if (catalog.upsertModel(model, Instant.now()) != 1) {
            throw problem("provider_instance_not_found", "模型引用的 Provider 实例不存在。");
        }
        return modelResponse(model);
    }

    @Override
    public List<ModelRouteResponseDTO> listRoutes(String modelId) {
        require(nonBlank(modelId), "modelId 不能为空。");
        return catalog.listRoutes(modelId.trim()).stream().map(ModelCatalogAdminCaseImpl::routeResponse).toList();
    }

    @Override
    public ModelRouteResponseDTO saveRoute(SaveModelRouteRequestDTO request) {
        require(request != null && nonBlank(request.routeId()) && nonBlank(request.modelId())
                && nonBlank(request.providerInstanceId()), "路由 ID、模型和 Provider 实例不能为空。");
        require(OPERATIONS.contains(request.operation()), "路由 operation 不受支持。");
        ModelCatalogRepository.ModelRoute route = new ModelCatalogRepository.ModelRoute(
                request.routeId().trim(), request.modelId().trim(), request.providerInstanceId().trim(),
                blankToNull(request.credentialId()), normalizeRouteModality(request.modality()),
                request.operation(), request.priority() == null ? 0 : request.priority(), request.enabled(),
                jsonObject(request.metadataJson()));
        if (catalog.upsertRoute(route, Instant.now()) != 1) {
            throw problem("route_target_not_found", "路由引用的模型、Provider 或凭证不存在。");
        }
        return routeResponse(route);
    }

    @Override
    public List<ModelCapabilityResponseDTO> listCapabilities(String modelId) {
        require(nonBlank(modelId), "modelId 不能为空。");
        return catalog.listCapabilities(modelId.trim()).stream().map(ModelCatalogAdminCaseImpl::capabilityResponse).toList();
    }

    @Override
    public ModelCapabilityResponseDTO saveCapability(SaveModelCapabilityRequestDTO request) {
        require(request != null && nonBlank(request.capabilityId()) && nonBlank(request.modelId()),
                "能力 ID 和模型不能为空。");
        require(OPERATIONS.contains(request.operation()), "能力 operation 不受支持。");
        ModelCatalogRepository.ModelCapability capability = new ModelCatalogRepository.ModelCapability(
                request.capabilityId().trim(), request.modelId().trim(), request.operation(),
                blankToNull(request.referenceSlot()), blankToNull(request.generationType()),
                jsonObject(request.parameterSchema()), request.enabled());
        if (catalog.upsertCapability(capability, Instant.now()) != 1) {
            throw problem("model_not_found", "能力引用的模型不存在。");
        }
        return capabilityResponse(capability);
    }

    private ModelDefinitionResponseDTO modelResponse(ModelCatalogRepository.ModelDefinition model) {
        return new ModelDefinitionResponseDTO(model.id(), normalizeResponseModality(model.modality()),
                model.providerInstanceId(), model.protocol(), model.displayName(), model.contextWindowTokens(),
                model.supportsVision(), model.supportsTools(), model.enabled(), model.metadataJson(),
                model.creditCost(), model.minModelTier());
    }

    private static ModelRouteResponseDTO routeResponse(ModelCatalogRepository.ModelRoute route) {
        return new ModelRouteResponseDTO(route.routeId(), route.modelId(), route.providerInstanceId(),
                route.credentialId(), normalizeResponseModality(route.modality()), route.operation(),
                route.priority(), route.enabled(), route.metadataJson());
    }

    private static ModelCapabilityResponseDTO capabilityResponse(ModelCatalogRepository.ModelCapability capability) {
        return new ModelCapabilityResponseDTO(capability.capabilityId(), capability.modelId(), capability.operation(),
                capability.referenceSlot(), capability.generationType(), capability.parameterSchema(), capability.enabled());
    }

    private String jsonObject(String value) {
        String normalized = blankTo(value, "{}");
        try {
            if (!json.readTree(normalized).isObject()) throw new IllegalArgumentException();
            return normalized;
        } catch (Exception exception) {
            throw problem("invalid_json", "metadataJson、parameterSchema 必须是 JSON 对象。");
        }
    }

    /** Structured reasoning block is validated on the same admin save path as the rest of metadata. */
    private void validateReasoning(String metadata) {
        try {
            Map<String, Object> values = json.readValue(metadata, new TypeReference<>() { });
            ReasoningCapability.validateMetadata(values);
        } catch (IllegalArgumentException exception) {
            throw problem("invalid_reasoning", exception.getMessage());
        } catch (Exception exception) {
            throw problem("invalid_json", "metadataJson、parameterSchema 必须是 JSON 对象。");
        }
    }

    private static String normalizeModelModality(String value) {
        String normalized = blankTo(value, "chat").toLowerCase();
        return "text".equals(normalized) ? "chat" : normalized;
    }

    private static String normalizeRouteModality(String value) {
        String normalized = blankTo(value, "text").toLowerCase();
        return "chat".equals(normalized) ? "text" : normalized;
    }

    private static String normalizeResponseModality(String value) {
        return "chat".equalsIgnoreCase(value) ? "text" : value;
    }

    private static String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static boolean nonBlank(String value) { return value != null && !value.isBlank(); }

    private static void require(boolean condition, String message) {
        if (!condition) throw problem("invalid_request", message);
    }

    private static ApiProblem problem(String code, String message) {
        return new ApiProblem(HttpStatus.BAD_REQUEST, code, message, false);
    }
}
