package io.github.lnyocly.zhiying.api.composer.dto;

import java.util.List;
import java.util.Map;

public record ComposerDraftRequestDTO(
        String schemaVersion,
        String projectId,
        String nodeId,
        String nodeKind,
        String modality,
        String operation,
        String prompt,
        Map<String, Object> richText,
        List<ComposerReferenceRequestDTO> references,
        String modelId,
        Map<String, Object> parameters,
        String clientRequestId
) {
}
