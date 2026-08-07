package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

final class StudioAgentIntentSupport {
    private StudioAgentIntentSupport() {
    }

    static List<Map<String, Object>> collect(List<Map<String, Object>> batches) {
        List<Map<String, Object>> intents = new ArrayList<>();
        for (Map<String, Object> batch : batches) {
            if (!(batch.get("payload") instanceof Map<?, ?> payload)) continue;
            Map<String, Object> intent = new HashMap<>();
            intent.put("previewId", String.valueOf(batch.get("previewId")));
            intent.put("status", "needs_confirm");
            intent.put("modality", textOrNull(payload.get("modality")));
            intent.put("modelId", textOrNull(payload.get("modelId")));
            intent.put("prompt", textOrNull(payload.get("prompt")));
            intent.put("aspectRatio", textOrNull(payload.get("aspectRatio")));
            intents.add(intent);
        }
        return intents;
    }

    static Map<String, Object> find(List<AgentMessageEntity> history, String previewId,
                                    StudioAgentPayloadMapper payloads) {
        for (int i = history.size() - 1; i >= 0; i--) {
            AgentMessageEntity message = history.get(i);
            if (!"assistant".equals(message.getRole())) continue;
            Object raw = payloads.readJson(message.getContentJson()).get("generationIntents");
            if (!(raw instanceof List<?> intents)) continue;
            for (Object element : intents) {
                if (element instanceof Map<?, ?> intent
                        && previewId.equals(String.valueOf(intent.get("previewId")))) {
                    Map<String, Object> copy = new HashMap<>();
                    intent.forEach((key, value) -> copy.put(String.valueOf(key), value));
                    return copy;
                }
            }
        }
        return null;
    }

    static String textOrNull(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value);
        return text.isBlank() || "null".equals(text) ? null : text;
    }
}
