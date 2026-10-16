package io.github.lnyocly.zhiying.api.generation.dto;

import java.util.List;

public record GenerationTaskAdminPageResponseDTO(
        List<GenerationTaskResponseDTO> items,
        long total,
        int offset,
        int limit
) {
}
