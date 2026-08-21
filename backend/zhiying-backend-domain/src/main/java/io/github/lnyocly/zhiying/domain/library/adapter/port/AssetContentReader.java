package io.github.lnyocly.zhiying.domain.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService.StoredContent;

/**
 * Reads stored bytes of an existing project asset. Used by generation paths that need the
 * asset content itself (e.g. image edit / 图生图 sends the source image to the provider)
 * rather than a delivery URL (our object storage is private; providers cannot fetch it).
 */
public interface AssetContentReader {
    StoredContent read(String projectId, String assetId);
}
