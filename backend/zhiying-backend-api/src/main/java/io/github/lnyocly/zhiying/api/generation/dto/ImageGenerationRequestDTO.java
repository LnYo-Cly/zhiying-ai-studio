package io.github.lnyocly.zhiying.api.generation.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record ImageGenerationRequestDTO(
        @NotBlank String model,
        @NotBlank String prompt,
        String size,
        @Min(1) @Max(4) Integer n,
        /** Optional owning project; results are stored under it when present. */
        String projectId
) {
}
