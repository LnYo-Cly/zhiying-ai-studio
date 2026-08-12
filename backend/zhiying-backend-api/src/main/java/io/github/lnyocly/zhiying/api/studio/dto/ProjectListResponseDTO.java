package io.github.lnyocly.zhiying.api.studio.dto;

import java.util.List;

public record ProjectListResponseDTO(
        String schemaVersion,
        List<ProjectResponseDTO> projects
) {
}
