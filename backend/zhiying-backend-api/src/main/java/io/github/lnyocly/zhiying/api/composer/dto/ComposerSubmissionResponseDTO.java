package io.github.lnyocly.zhiying.api.composer.dto;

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
            java.util.List<String> assetIds,
            String outputNodeId
    ) {
    }

    public record Error(String code, String message) {
    }
}
