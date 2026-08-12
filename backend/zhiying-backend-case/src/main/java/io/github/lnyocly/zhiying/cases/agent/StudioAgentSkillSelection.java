package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Component
final class StudioAgentSkillSelection {
    private final SkillCatalogPort catalog;
    private final StudioAgentPayloadMapper payloads;

    StudioAgentSkillSelection(SkillCatalogPort catalog, ObjectMapper objectMapper) {
        this.catalog = catalog;
        this.payloads = new StudioAgentPayloadMapper(objectMapper);
    }

    List<String> validate(List<String> skillIds) {
        if (skillIds == null || skillIds.isEmpty()) return List.of();
        List<String> requested = skillIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
        if (requested.isEmpty()) return List.of();
        try {
            catalog.resolvePublicIds(requested);
            return requested;
        } catch (IllegalArgumentException exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "SKILL_UNAVAILABLE", "Skill is unavailable", false);
        }
    }

    List<String> read(AgentSessionEntity session) {
        Object value = payloads.readJson(session.getMetadataJson()).get("selectedSkillIds");
        if (!(value instanceof List<?> values)) return List.of();
        return values.stream().map(StudioAgentSkillSelection::textOrNull)
                .filter(valueText -> valueText != null).distinct().toList();
    }

    List<String> runtimeNames(List<String> publicIds) {
        if (publicIds.isEmpty()) return List.of();
        return catalog.resolvePublicIds(publicIds).stream()
                .map(SkillCatalogPort.RuntimeSkill::runtimeName).toList();
    }

    String writeMetadata(AgentSessionEntity session, List<String> skillIds) {
        Map<String, Object> metadata = new HashMap<>(payloads.readJson(session.getMetadataJson()));
        metadata.put("selectedSkillIds", skillIds);
        return payloads.writeJson(metadata);
    }

    private static String textOrNull(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value);
        return text.isBlank() || "null".equals(text) ? null : text;
    }
}
