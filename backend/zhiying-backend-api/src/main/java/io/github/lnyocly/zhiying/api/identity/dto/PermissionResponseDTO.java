package io.github.lnyocly.zhiying.api.identity.dto;

/** Admin-facing representation of one grantable permission code. */
public record PermissionResponseDTO(
        String code,
        String name,
        String module,
        String description
) {
}
