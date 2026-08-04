package io.github.lnyocly.zhiying.api.studio.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProjectRequestDTO(
        @NotBlank @Size(max = 120) String title,
        @Size(max = 1000) String description
) {
}
