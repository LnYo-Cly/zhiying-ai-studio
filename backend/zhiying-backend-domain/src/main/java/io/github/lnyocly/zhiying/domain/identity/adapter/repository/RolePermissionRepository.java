package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.PermissionEntity;

import java.util.List;

/**
 * Role-based access control data access. Acts as the shared service contract used both
 * by the Sa-Token permission provider ({@code StpInterfaceImpl}, infrastructure layer)
 * and by the admin use-case service ({@code IRbacCase}). The admin role resolves to
 * {@code ["*"]} purely from the seeded {@code sys_role_permission} row.
 */
public interface RolePermissionRepository {

    /** Permission codes granted to a role (admin -> ["*"]). */
    List<String> listPermissionCodesForRole(String role);

    /** Full permission catalog. */
    List<PermissionEntity> listAll();

    /** Whole-role replace: delete existing grants then insert the given codes. */
    void replaceRolePermissions(String role, List<String> permissionCodes);
}
