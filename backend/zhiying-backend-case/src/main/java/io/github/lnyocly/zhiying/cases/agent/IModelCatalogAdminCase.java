package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ModelCapabilityResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelDefinitionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelRouteResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCapabilityRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCatalogRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelRouteRequestDTO;

import java.util.List;

public interface IModelCatalogAdminCase {
    List<ModelDefinitionResponseDTO> listModels();

    ModelDefinitionResponseDTO saveModel(SaveModelCatalogRequestDTO request);

    List<ModelRouteResponseDTO> listRoutes(String modelId);

    ModelRouteResponseDTO saveRoute(SaveModelRouteRequestDTO request);

    List<ModelCapabilityResponseDTO> listCapabilities(String modelId);

    ModelCapabilityResponseDTO saveCapability(SaveModelCapabilityRequestDTO request);
}
