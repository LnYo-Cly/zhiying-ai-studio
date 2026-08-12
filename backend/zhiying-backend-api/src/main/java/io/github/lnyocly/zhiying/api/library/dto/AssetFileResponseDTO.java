package io.github.lnyocly.zhiying.api.library.dto;

import java.time.Instant;

public record AssetFileResponseDTO(
        String schemaVersion,
        String fileId,
        String assetId,
        String kind,
        String storageUri,
        String deliveryUrl,
        String checksumSha256,
        long sizeBytes,
        String originalFilename,
        String contentType,
        Instant createdAt
) {
    public AssetFileResponseDTO(
            String schemaVersion,
            String fileId,
            String assetId,
            String kind,
            String storageUri,
            String checksumSha256,
            long sizeBytes,
            String originalFilename,
            String contentType,
            Instant createdAt
    ) {
        this(schemaVersion, fileId, assetId, kind, storageUri, null, checksumSha256,
                sizeBytes, originalFilename, contentType, createdAt);
    }
}
