package io.github.lnyocly.zhiying.api.studio.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record ProjectWorkspaceSaveRequestDTO(
        @NotBlank String schemaVersion,
        @Min(0) long expectedRevision,
        @NotNull JsonNode workflow,
        @NotNull JsonNode worldbook
) {
}
