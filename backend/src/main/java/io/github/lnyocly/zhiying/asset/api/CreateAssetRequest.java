package io.github.lnyocly.zhiying.asset.api;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CreateAssetRequest(
        @NotBlank @Size(max = 32) String type,
        @NotBlank @Size(max = 120) String name,
        List<@Size(max = 64) String> tags,
        @Size(max = 32) String status,
        JsonNode metadata
) {
}
