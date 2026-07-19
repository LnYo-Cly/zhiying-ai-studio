package io.github.lnyocly.zhiying.project.api;

import jakarta.validation.constraints.Size;

public record UpdateProjectRequest(
        @Size(max = 120) String title,
        @Size(max = 1000) String description,
        @Size(max = 32) String status
) {
}
