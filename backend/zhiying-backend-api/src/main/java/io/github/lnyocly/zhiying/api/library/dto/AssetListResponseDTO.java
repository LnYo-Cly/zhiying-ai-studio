package io.github.lnyocly.zhiying.api.library.dto;

import java.util.List;

public record AssetListResponseDTO(
        String schemaVersion,
        List<AssetResponseDTO> assets
) {
}
