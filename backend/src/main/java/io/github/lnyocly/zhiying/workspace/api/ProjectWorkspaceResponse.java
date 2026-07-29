package io.github.lnyocly.zhiying.workspace.api;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;

public record ProjectWorkspaceResponse(
        String schemaVersion,
        String projectId,
        long revision,
        JsonNode workflow,
        JsonNode worldbook,
        Instant updatedAt
) {
}
