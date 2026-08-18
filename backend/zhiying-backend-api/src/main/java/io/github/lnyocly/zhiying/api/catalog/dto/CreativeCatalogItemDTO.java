package io.github.lnyocly.zhiying.api.catalog.dto;

import java.util.List;
import java.util.Map;

public record CreativeCatalogItemDTO(
        String id,
        String kind,
        String name,
        String previewUri,
        Map<String, Object> promptPayload,
        String authorId,
        String authorName,
        boolean commercial,
        List<String> tags,
        int sortRank,
        long usageCount,
        String status,
        List<String> modelConstraints,
        boolean favorited
) {
}
