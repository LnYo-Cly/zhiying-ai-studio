package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCatalogRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelRouteRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ModelCatalogAdminCaseTest {
    @Test
    void adminWritesModelAndRouteWithNormalizedModality() {
        Catalog catalog = new Catalog();
        ModelCatalogAdminCaseImpl service = new ModelCatalogAdminCaseImpl(catalog, new ObjectMapper());

        var model = service.saveModel(new SaveModelCatalogRequestDTO(
                "gpt-test", "text", "provider-one", "openai_chat_completions", "测试模型",
                8192, false, true, true, "{}", 2, "free"));
        var route = service.saveRoute(new SaveModelRouteRequestDTO(
                "route-test", "gpt-test", "provider-one", null, "text", "generate", 0, true, "{}"));

        assertEquals("text", model.modality());
        assertEquals("text", route.modality());
        assertEquals("chat", catalog.models.get(0).modality());
        assertEquals("route-test", catalog.routes.get(0).routeId());
    }

    @Test
    void unknownProviderAndInvalidJsonFailBeforeReportingSuccess() {
        Catalog catalog = new Catalog();
        catalog.modelRows = 0;
        ModelCatalogAdminCaseImpl service = new ModelCatalogAdminCaseImpl(catalog, new ObjectMapper());

        assertEquals("provider_instance_not_found", assertThrows(ApiProblem.class, () -> service.saveModel(
                new SaveModelCatalogRequestDTO("m", "text", "missing", null, "模型", null,
                        false, false, true, "{}", 1, "free"))).code());

        catalog.modelRows = 1;
        assertEquals("invalid_json", assertThrows(ApiProblem.class, () -> service.saveModel(
                new SaveModelCatalogRequestDTO("m", "text", "provider", null, "模型", null,
                        false, false, true, "[]", 1, "free"))).code());
    }

    @Test
    void invalidReasoningCapabilityIsRejectedOnSave() {
        Catalog catalog = new Catalog();
        ModelCatalogAdminCaseImpl service = new ModelCatalogAdminCaseImpl(catalog, new ObjectMapper());

        assertEquals("invalid_reasoning", assertThrows(ApiProblem.class, () -> service.saveModel(
                new SaveModelCatalogRequestDTO("m", "chat", "provider", "openai_chat_completions", "模型",
                        null, false, true, true,
                        """
                        {"reasoning":{"supported":true,"levels":["low"],
                        "dialect":"unknown_dialect"}}
                        """, 1, "free"))).code());
        assertEquals(0, catalog.models.size());
    }

    private static final class Catalog implements ModelCatalogRepository {
        private final List<ModelDefinition> models = new ArrayList<>();
        private final List<ModelRoute> routes = new ArrayList<>();
        private int modelRows = 1;
        public List<Map<String, Object>> listEnabled(String modality) { return List.of(); }
        public Map<String, Object> findById(String id) { return Map.of(); }
        public int upsertModel(ModelDefinition model, Instant now) { models.add(model); return modelRows; }
        public int upsertRoute(ModelRoute route, Instant now) { routes.add(route); return 1; }
    }
}
