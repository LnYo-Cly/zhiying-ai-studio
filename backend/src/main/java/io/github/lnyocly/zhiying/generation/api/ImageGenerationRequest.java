package io.github.lnyocly.zhiying.generation.api;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record ImageGenerationRequest(
        @NotBlank String model,
        @NotBlank String prompt,
        String size,
        @Min(1) @Max(4) Integer n
) {
}
