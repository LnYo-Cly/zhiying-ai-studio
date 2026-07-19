package io.github.lnyocly.zhiying.asset.api;

import java.time.Instant;

public record AssetFileResponse(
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
}
