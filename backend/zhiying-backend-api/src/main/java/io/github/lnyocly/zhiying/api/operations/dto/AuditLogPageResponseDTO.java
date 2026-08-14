package io.github.lnyocly.zhiying.api.operations.dto;

import java.util.List;

public record AuditLogPageResponseDTO(
        List<AuditLogResponseDTO> items,
        long total,
        int page,
        int size
) {
}
