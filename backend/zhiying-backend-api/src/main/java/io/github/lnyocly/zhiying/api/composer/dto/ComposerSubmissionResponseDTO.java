package io.github.lnyocly.zhiying.api.composer.dto;

import java.util.List;
import java.util.Map;

public record ComposerSubmissionResponseDTO(
        String submissionId,
        String status,
        String modality,
        String taskId,
        int reservedCredits,
        int progress,
        Result result,
        Error error
) {
    public record Result(
            String markdown,
            Map<String, Object> richText,
            List<String> assetIds,
            String outputNodeId,
            List<Map<String, Object>> linkedReferences
    ) {
        public Result(String markdown, Map<String, Object> richText, List<String> assetIds, String outputNodeId) {
            this(markdown, richText, assetIds, outputNodeId, null);
        }
    }

    public record Error(String code, String message) {
    }
}
