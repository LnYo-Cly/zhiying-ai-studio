package io.github.lnyocly.zhiying.api.catalog.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record SaveCreativeCatalogItemRequestDTO(
        @Size(max = 64) String id,
        @NotBlank @Size(max = 32) String kind,
        @NotBlank @Size(max = 160) String name,
        @Size(max = 512) String previewUri,
        JsonNode promptPayload,
        @Size(max = 120) String authorName,
        Boolean commercial,
        List<@Size(max = 64) String> tags,
        Integer sortRank,
        @Size(max = 16) String status,
        List<@Size(max = 64) String> modelConstraints
) {
}
