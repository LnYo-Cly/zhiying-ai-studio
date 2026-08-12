package io.github.lnyocly.zhiying.domain.composer.model;

public record ComposerReference(
        String referenceId,
        String sourceNodeId,
        String sourceNodeKind,
        String edgeId,
        String slot,
        int ordinal,
        String assetId
) {
}
