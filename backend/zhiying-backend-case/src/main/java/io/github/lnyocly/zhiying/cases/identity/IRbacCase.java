package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.PermissionResponseDTO;

import java.util.List;

/**
 * Admin use-case service for the fine-grained permission catalog and role grants.
 * The Sa-Token permission provider reads role grants directly from the underlying
 * {@code RolePermissionRepository} (it lives in infrastructure, which cannot depend
 * on this case module); this service covers the admin console operations.
 */
public interface IRbacCase {

    List<PermissionResponseDTO> listAllPermissions();

    /** Permission codes granted to a role (admin -> ["*"]). */
    List<String> listPermissionCodesForRole(String role);

    void replaceRolePermissions(String role, List<String> permissionCodes);
}
