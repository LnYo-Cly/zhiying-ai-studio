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
        String deliveryUrl,
        JsonNode metadata,
        List<AssetFileResponseDTO> files,
        Instant createdAt,
        Instant updatedAt
) {
    public AssetResponseDTO(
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
        this(schemaVersion, assetId, projectId, type, name, status, tags, storageUri, previewUri,
                null, metadata, files, createdAt, updatedAt);
    }
}
