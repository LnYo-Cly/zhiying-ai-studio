package io.github.lnyocly.zhiying.domain.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService.StoredContent;

/**
 * Reads stored bytes of an existing project asset. Used by generation paths that need the
 * asset content itself (e.g. image edit / 图生图 sends the source image to the provider).
 *
 * <p>{@link #presignGetUrl} exposes a short-lived public GET URL for the same asset —
 * the storage endpoint is public (RustFS/S3), so external providers can fetch it
 * directly; implementations without a public endpoint return null and callers fall
 * back to inline bytes.
 */
public interface AssetContentReader {
    StoredContent read(String projectId, String assetId);

    /** 临时公网 GET URL（编辑源图直传外部网关）；不可用时返回 null。 */
    default String presignGetUrl(String projectId, String assetId, java.time.Duration ttl) {
        return null;
    }
}
