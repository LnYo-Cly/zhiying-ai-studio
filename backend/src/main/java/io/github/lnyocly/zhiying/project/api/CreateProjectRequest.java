package io.github.lnyocly.zhiying.project.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProjectRequest(
        @NotBlank @Size(max = 120) String title,
        @Size(max = 1000) String description
) {
}
