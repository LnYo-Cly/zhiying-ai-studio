package io.github.lnyocly.zhiying.api.studio.dto;

import jakarta.validation.constraints.Size;

public record UpdateProjectRequestDTO(
        @Size(max = 120) String title,
        @Size(max = 1000) String description,
        @Size(max = 32) String status
) {
}
