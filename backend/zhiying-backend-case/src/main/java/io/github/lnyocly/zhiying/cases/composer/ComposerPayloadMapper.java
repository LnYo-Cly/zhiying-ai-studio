package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;

import java.util.List;
import java.util.Map;

final class ComposerPayloadMapper {
    private final ObjectMapper objectMapper;

    ComposerPayloadMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    ComposerQuoteResponseDTO quote(ComposerQuote value) {
        return new ComposerQuoteResponseDTO(value.quoteId(), value.modelId(), value.modality(), value.operation(),
                value.estimatedCredits(), value.balance(), value.expiresAt(), stringList(value.warningsJson()));
    }

    ComposerSubmissionResponseDTO submission(ComposerSubmission value) {
        Map<String, Object> result = objectMap(value.resultJson());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> linked = result.get("linkedReferences") instanceof List<?> raw
                ? raw.stream().filter(item -> item instanceof Map<?, ?>)
                .map(item -> {
                    java.util.LinkedHashMap<String, Object> row = new java.util.LinkedHashMap<>();
                    ((Map<?, ?>) item).forEach((key, val) -> row.put(String.valueOf(key), val));
                    return Map.<String, Object>copyOf(row);
                }).toList()
                : null;
        ComposerSubmissionResponseDTO.Result responseResult = result.isEmpty() ? null
                : new ComposerSubmissionResponseDTO.Result(
                        string(result.get("markdown")), map(result.get("richText")),
                        list(result.get("assetIds")), string(result.get("outputNodeId")), linked);
        ComposerSubmissionResponseDTO.Error responseError = value.errorCode() == null ? null
                : new ComposerSubmissionResponseDTO.Error(value.errorCode(), value.errorMessage());
        return new ComposerSubmissionResponseDTO(value.submissionId(), value.status(), value.modality(),
                value.taskId(), value.reservedCredits(), value.progress(), responseResult, responseError);
    }

    private List<String> stringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() { });
        } catch (Exception exception) {
            return List.of();
        }
    }

    private Map<String, Object> objectMap(String json) {
        if (json == null || json.isBlank() || "{}".equals(json)) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() { });
        } catch (Exception exception) {
            return Map.of();
        }
    }

    private static Map<String, Object> map(Object value) {
        if (!(value instanceof Map<?, ?> raw)) return null;
        java.util.LinkedHashMap<String, Object> result = new java.util.LinkedHashMap<>();
        raw.forEach((key, item) -> result.put(String.valueOf(key), item));
        return Map.copyOf(result);
    }

    private static List<String> list(Object value) {
        if (!(value instanceof Iterable<?> raw)) return null;
        java.util.ArrayList<String> result = new java.util.ArrayList<>();
        raw.forEach(item -> result.add(String.valueOf(item)));
        return List.copyOf(result);
    }

    private static String string(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
