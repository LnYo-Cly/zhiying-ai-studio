package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentModelPreferenceRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ReasoningCapability;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class AgentThinkingPreferenceCaseImpl implements IStudioAgentPreferenceCase {
    private final CurrentUserPort currentUser;
    private final ModelCatalogRepository catalog;
    private final AgentModelPreferenceRepository preferences;
    private final ObjectMapper json;

    public AgentThinkingPreferenceCaseImpl(CurrentUserPort currentUser,
                                           ModelCatalogRepository catalog,
                                           AgentModelPreferenceRepository preferences,
                                           ObjectMapper json) {
        this.currentUser = currentUser;
        this.catalog = catalog;
        this.preferences = preferences;
        this.json = json;
    }

    @Override
    public ThinkingPreferenceResponseDTO getThinkingPreference(String modelId) {
        String id = requireModelId(modelId);
        ReasoningCapability capability = capability(id);
        ThinkingLevel stored = preferences.find(currentUser.userId(), id);
        if (capability == null) {
            return new ThinkingPreferenceResponseDTO(id,
                    stored == null ? ThinkingLevel.OFF.name() : stored.name(), false, List.of());
        }
        ThinkingLevel requested = stored == null ? ThinkingLevel.MEDIUM : stored;
        return response(id, capability, capability.effectiveLevel(requested));
    }

    @Override
    public ThinkingPreferenceResponseDTO saveThinkingPreference(ThinkingPreferenceRequestDTO request) {
        require(request != null, "modelId 和 level 不能为空。");
        String modelId = requireModelId(request.modelId());
        ThinkingLevel level = ThinkingLevel.fromWire(request.level());
        require(level != null, "thinking level 不受支持。");
        ReasoningCapability capability = capability(modelId);
        if (capability == null) {
            require(level == ThinkingLevel.OFF, "该模型未声明思考能力，只能关闭思考。");
        } else {
            require(level == ThinkingLevel.OFF || capability.levels().contains(level),
                    "该模型不支持所选思考等级。");
        }
        preferences.save(currentUser.userId(), modelId, level);
        if (capability == null) {
            return new ThinkingPreferenceResponseDTO(modelId, level.name(), false, List.of());
        }
        return response(modelId, capability, capability.effectiveLevel(level));
    }

    private ReasoningCapability capability(String modelId) {
        Map<String, Object> model = catalog.findById(modelId);
        if (model == null || model.isEmpty()) {
            throw problem("model_not_found", "模型不存在：" + modelId);
        }
        Object raw = model.get("metadataJson");
        if (!(raw instanceof String text) || text.isBlank()) {
            return null;
        }
        try {
            Map<String, Object> metadata = json.readValue(text, new TypeReference<>() { });
            return ReasoningCapability.fromMetadata(metadata);
        } catch (Exception exception) {
            return null;
        }
    }

    private static ThinkingPreferenceResponseDTO response(String modelId, ReasoningCapability capability,
                                                          ThinkingLevel level) {
        return new ThinkingPreferenceResponseDTO(modelId, level.name(), true, capability.levelWires());
    }

    private static String requireModelId(String modelId) {
        require(modelId != null && !modelId.isBlank(), "modelId 不能为空。");
        return modelId.trim();
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw problem("invalid_request", message);
    }

    private static ApiProblem problem(String code, String message) {
        return new ApiProblem(HttpStatus.BAD_REQUEST, code, message, false);
    }
}
