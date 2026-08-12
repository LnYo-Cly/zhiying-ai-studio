package io.github.lnyocly.zhiying.api.library.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Size;

import java.util.List;

public record UpdateAssetRequestDTO(
        @Size(max = 120) String name,
        List<@Size(max = 64) String> tags,
        @Size(max = 32) String status,
        JsonNode metadata
) {
}
