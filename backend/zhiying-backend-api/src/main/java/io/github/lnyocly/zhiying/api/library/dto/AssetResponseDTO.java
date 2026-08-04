package io.github.lnyocly.zhiying.api.library.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.List;

public record AssetResponseDTO(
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
        List<AssetFileResponseDTO> files,
        Instant createdAt,
        Instant updatedAt
) {
}
