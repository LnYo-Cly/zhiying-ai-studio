package io.github.lnyocly.zhiying.workspace.api;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record ProjectWorkspaceSaveRequest(
        @NotBlank String schemaVersion,
        @Min(0) long expectedRevision,
        @NotNull JsonNode workflow,
        @NotNull JsonNode worldbook
) {
}
