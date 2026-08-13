package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.api.identity.dto.PermissionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.ReplaceRolePermissionsRequestDTO;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.identity.IRbacCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Internal admin RBAC API. Auth is enforced by {@code SaTokenSecurityConfig} for all
 * {@code /api/v1/admin/**} routes (staff/admin only), mirroring {@code AdminController}.
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class RolePermissionController {

    private final IRbacCase rbacService;
    private final IAuditLogCase auditLogCase;
    private final IIdentityCase identityCase;

    @GetMapping("/permissions")
    public List<PermissionResponseDTO> listPermissions() {
        return rbacService.listAllPermissions();
    }

    @GetMapping("/roles/{role}/permissions")
    public List<String> listRolePermissions(@PathVariable String role) {
        return rbacService.listPermissionCodesForRole(role);
    }

    @PutMapping("/roles/{role}/permissions")
    public Map<String, Object> replaceRolePermissions(@PathVariable String role,
                                                      @RequestBody ReplaceRolePermissionsRequestDTO request) {
        rbacService.replaceRolePermissions(role, request.permissionCodes());
        auditLogCase.record(
                identityCase.currentUserId(),
                "admin.rbac.replace",
                role,
                "ok",
                Map.of("count", request.permissionCodes() == null ? 0 : request.permissionCodes().size())
        );
        return Map.of("ok", true);
    }
}
