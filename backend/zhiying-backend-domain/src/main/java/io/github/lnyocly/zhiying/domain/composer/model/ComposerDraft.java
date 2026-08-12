package io.github.lnyocly.zhiying.domain.composer.model;

import java.util.List;
import java.util.Map;

public record ComposerDraft(
        String schemaVersion,
        String projectId,
        String nodeId,
        String nodeKind,
        String modality,
        String operation,
        String prompt,
        Map<String, Object> richText,
        List<ComposerReference> references,
        String modelId,
        Map<String, Object> parameters,
        String clientRequestId
) {
}
