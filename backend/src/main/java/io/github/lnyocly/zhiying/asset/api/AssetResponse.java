package io.github.lnyocly.zhiying.asset.api;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.List;

public record AssetResponse(
        String schemaVersion,
        String assetId,
        String projectId,
        String type,
        String name,
        String status,
        List<String> tags,
        String storageUri,
        String previewUri,
        JsonNode metadata,
        List<AssetFileResponse> files,
        Instant createdAt,
        Instant updatedAt
) {
}
