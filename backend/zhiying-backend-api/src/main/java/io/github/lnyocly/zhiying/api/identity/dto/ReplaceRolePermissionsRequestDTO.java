package io.github.lnyocly.zhiying.api.identity.dto;

import java.util.List;

/** Body for {@code PUT /api/v1/admin/roles/{role}/permissions}; replaces the role's grants wholesale. */
public record ReplaceRolePermissionsRequestDTO(
        List<String> permissionCodes
) {
}
