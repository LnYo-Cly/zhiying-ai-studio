package io.github.lnyocly.zhiying.project.api;

import java.util.List;

public record ProjectListResponse(
        String schemaVersion,
        List<ProjectResponse> projects
) {
}
