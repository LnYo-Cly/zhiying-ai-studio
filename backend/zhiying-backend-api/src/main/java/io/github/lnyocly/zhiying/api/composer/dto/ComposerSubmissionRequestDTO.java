package io.github.lnyocly.zhiying.api.composer.dto;

public record ComposerSubmissionRequestDTO(
        String quoteId,
        ComposerDraftRequestDTO draft
) {
}
