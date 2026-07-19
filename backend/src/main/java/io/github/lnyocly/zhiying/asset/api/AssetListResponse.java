package io.github.lnyocly.zhiying.asset.api;

import java.util.List;

public record AssetListResponse(
        String schemaVersion,
        List<AssetResponse> assets
) {
}
