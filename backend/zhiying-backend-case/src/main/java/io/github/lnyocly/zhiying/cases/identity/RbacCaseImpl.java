package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.PermissionResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.RolePermissionRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.PermissionEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
public class RbacCaseImpl implements IRbacCase {

    private static final Set<String> KNOWN_ROLES = Set.of("user", "staff", "admin");

    private final RolePermissionRepository rolePermissions;

    public RbacCaseImpl(RolePermissionRepository rolePermissions) {
        this.rolePermissions = rolePermissions;
    }

    @Override
    public List<PermissionResponseDTO> listAllPermissions() {
        return rolePermissions.listAll().stream()
                .map(p -> new PermissionResponseDTO(p.getPermissionCode(), p.getName(), p.getModule(), p.getDescription()))
                .toList();
    }

    @Override
    public List<String> listPermissionCodesForRole(String role) {
        if (role == null || role.isBlank()) {
            return List.of();
        }
        return rolePermissions.listPermissionCodesForRole(role);
    }

    @Override
    public void replaceRolePermissions(String role, List<String> permissionCodes) {
        if (role == null || !KNOWN_ROLES.contains(role)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "rbac.invalid_role",
                    "Unknown role: " + role, false);
        }
        // ponytail: trim + dedup here so the adapter stays a thin pass-through and the
        // composite PK can never hit a DuplicateKeyException.
        LinkedHashSet<String> clean = new LinkedHashSet<>();
        if (permissionCodes != null) {
            for (String code : permissionCodes) {
                if (code != null && !code.isBlank()) {
                    clean.add(code.trim());
                }
            }
        }
        if (clean.contains("*") && !"admin".equals(role)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "rbac.wildcard_admin_only",
                    "通配权限 * 仅限 admin 角色", false);
        }
        rolePermissions.replaceRolePermissions(role, List.copyOf(clean));
    }
}
