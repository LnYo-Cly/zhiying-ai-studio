package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentModelPreferenceRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AgentThinkingPreferenceCaseTest {

    private static final String REASONING_MODEL = """
            {"reasoning":{"supported":true,"levels":["low","medium"],
            "dialect":"openai_reasoning_effort","maxOutputTokensFloor":8192}}
            """;

    @Test
    void rejectsLevelsOutsideDeclaredCapabilityAndOff() {
        AtomicReference<String> user = new AtomicReference<>("user_a");
        AgentThinkingPreferenceCaseImpl service = service(user, REASONING_MODEL);

        assertEquals("invalid_request", assertThrows(ApiProblem.class, () -> service.saveThinkingPreference(
                new ThinkingPreferenceRequestDTO("model_reasoning", "HIGH"))).code());
        assertEquals("invalid_request", assertThrows(ApiProblem.class, () -> service.saveThinkingPreference(
                new ThinkingPreferenceRequestDTO("model_reasoning", "extreme"))).code());
    }

    @Test
    void preferenceIsOwnedByTheCurrentUser() {
        AtomicReference<String> user = new AtomicReference<>("user_a");
        AgentThinkingPreferenceCaseImpl service = service(user, REASONING_MODEL);

        service.saveThinkingPreference(new ThinkingPreferenceRequestDTO("model_reasoning", "LOW"));
        assertEquals("LOW", service.getThinkingPreference("model_reasoning").level());

        user.set("user_b");
        assertEquals("MEDIUM", service.getThinkingPreference("model_reasoning").level(),
                "another user must not see user_a's stored preference");
    }

    @Test
    void unsupportedModelOnlyAcceptsOffAndNeverExposesLevels() {
        AtomicReference<String> user = new AtomicReference<>("user_a");
        AgentThinkingPreferenceCaseImpl service = service(user, "{}");

        assertEquals("invalid_request", assertThrows(ApiProblem.class, () -> service.saveThinkingPreference(
                new ThinkingPreferenceRequestDTO("model_reasoning", "MEDIUM"))).code());
        var response = service.saveThinkingPreference(
                new ThinkingPreferenceRequestDTO("model_reasoning", "OFF"));
        assertEquals("OFF", response.level());
        assertEquals(false, response.supported());
        assertEquals(List.of(), response.levels());
    }

    private static AgentThinkingPreferenceCaseImpl service(AtomicReference<String> user, String metadataJson) {
        CurrentUserPort currentUser = user::get;
        ModelCatalogRepository catalog = new ModelCatalogRepository() {
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                return List.of();
            }

            @Override
            public Map<String, Object> findById(String id) {
                return Map.of("id", id, "metadataJson", metadataJson);
            }
        };
        return new AgentThinkingPreferenceCaseImpl(currentUser, catalog,
                new MemoryPreferences(), new ObjectMapper());
    }

    private static final class MemoryPreferences implements AgentModelPreferenceRepository {
        private final Map<String, ThinkingLevel> values = new HashMap<>();

        @Override
        public ThinkingLevel find(String userId, String modelId) {
            return values.get(userId + "|" + modelId);
        }

        @Override
        public void save(String userId, String modelId, ThinkingLevel level) {
            values.put(userId + "|" + modelId, level);
        }
    }
}
