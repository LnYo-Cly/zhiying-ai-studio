package io.github.lnyocly.zhiying.api.studio.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;

public record ProjectWorkspaceResponseDTO(
        String schemaVersion,
        String projectId,
        long revision,
        JsonNode workflow,
        JsonNode worldbook,
        Instant updatedAt
) {
}
