package io.github.lnyocly.zhiying.api.generation.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record GenerationRequestDTO(
        @NotBlank String schemaVersion,
        @NotBlank String projectId,
        @NotBlank String idempotencyKey,
        @NotBlank String model,
        @NotNull @Min(1) @Max(4) Integer candidateCount,
        @NotNull JsonNode referencePackage
) {
}
