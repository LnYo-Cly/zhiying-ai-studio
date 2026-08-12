package io.github.lnyocly.zhiying.api.composer.dto;

public record ComposerReferenceRequestDTO(
        String referenceId,
        String sourceNodeId,
        String sourceNodeKind,
        String edgeId,
        String slot,
        Integer ordinal,
        String assetId
) {
}
