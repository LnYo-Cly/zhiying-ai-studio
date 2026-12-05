package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Builds canonical generation-request packages for agent intent and approved batch items. */
final class GenerationIntentPackages {

    private GenerationIntentPackages() {
    }

    static GenerationRequestDTO singleRequest(ObjectMapper objectMapper, String projectId, String modelId,
                                              String prompt, String aspectRatio, String intentKey) {
        String idem = "agent_" + (intentKey == null || intentKey.isBlank()
                ? UUID.randomUUID().toString() : intentKey);
        String shotId = "shot_" + HexFormat.of().formatHex(sha256(idem)).substring(0, 16);

        ObjectNode shot = objectMapper.createObjectNode();
        shot.put("id", shotId);
        shot.put("prompt", prompt == null || prompt.isBlank() ? "agent generation" : prompt);
        shot.put("targetSeconds", 5);
        if (aspectRatio != null && !aspectRatio.isBlank()) {
            shot.put("aspectRatio", aspectRatio);
        }
        ObjectNode scene = objectMapper.createObjectNode();
        scene.set("references", objectMapper.createArrayNode());

        ObjectNode reference = objectMapper.createObjectNode();
        reference.put("origin", "agent");
        reference.set("shot", shot);
        reference.set("characters", objectMapper.createArrayNode());
        reference.set("looseReferences", objectMapper.createArrayNode());
        reference.set("missingReferenceIds", objectMapper.createArrayNode());
        reference.set("scene", scene);
        reference.set("continuity", objectMapper.createObjectNode());

        String model = modelId == null || modelId.isBlank()
                ? GenerationTaskCaseImpl.DEFAULT_AGENT_VIDEO_MODEL : modelId;
        return new GenerationRequestDTO(
                GenerationRequestNormalizer.REQUEST_SCHEMA,
                projectId == null || projectId.isBlank() ? "project_agent" : projectId,
                idem, model, 1, reference);
    }

    static GenerationRequestDTO batchRequest(ObjectMapper objectMapper, String projectId, String modelId,
                                             String prompt, Map<String, Object> spec,
                                             List<Map<String, Object>> references, String intentKey) {
        String idem = "agent_" + (intentKey == null || intentKey.isBlank()
                ? UUID.randomUUID().toString() : intentKey);
        String shotId = "shot_" + HexFormat.of().formatHex(sha256(idem)).substring(0, 16);
        Map<String, Object> resolvedSpec = spec == null ? Map.of() : spec;
        int count = intValue(resolvedSpec.get("count"), 1);

        ObjectNode shot = objectMapper.createObjectNode();
        shot.put("id", shotId);
        shot.put("prompt", prompt == null || prompt.isBlank() ? "agent generation" : prompt);
        shot.put("targetSeconds", intValue(resolvedSpec.get("durationSeconds"), 5));
        putIfPresent(shot, "aspectRatio", resolvedSpec.get("aspectRatio"));
        putIfPresent(shot, "resolution", resolvedSpec.get("resolution"));
        putIfPresent(shot, "quality", resolvedSpec.get("quality"));
        putIfPresent(shot, "generateAudio", resolvedSpec.get("generateAudio"));
        shot.set("spec", objectMapper.valueToTree(resolvedSpec));

        ObjectNode reference = objectMapper.createObjectNode();
        reference.put("origin", "agent");
        reference.set("shot", shot);
        reference.set("characters", objectMapper.createArrayNode());
        reference.set("looseReferences", objectMapper.createArrayNode());
        reference.set("missingReferenceIds", objectMapper.createArrayNode());
        reference.set("references", objectMapper.valueToTree(references == null ? List.of() : references));
        ObjectNode scene = objectMapper.createObjectNode();
        scene.set("references", objectMapper.createArrayNode());
        reference.set("scene", scene);
        reference.set("continuity", objectMapper.createObjectNode());

        String model = modelId == null || modelId.isBlank()
                ? GenerationTaskCaseImpl.DEFAULT_AGENT_VIDEO_MODEL : modelId;
        return new GenerationRequestDTO(
                GenerationRequestNormalizer.REQUEST_SCHEMA,
                projectId == null || projectId.isBlank() ? "project_agent" : projectId,
                idem,
                model,
                Math.max(1, Math.min(4, count)),
                reference);
    }

    private static void putIfPresent(ObjectNode node, String field, Object value) {
        if (value == null) {
            return;
        }
        if (value instanceof Number number) {
            node.put(field, number.intValue());
        } else if (value instanceof Boolean bool) {
            node.put(field, bool);
        } else {
            node.put(field, String.valueOf(value));
        }
    }

    private static int intValue(Object value, int fallback) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text) {
            try {
                return Integer.parseInt(text.strip());
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception exception) {
            throw new IllegalStateException("SHA-256 不可用", exception);
        }
    }
}
