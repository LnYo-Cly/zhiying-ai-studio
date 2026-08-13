package io.github.lnyocly.zhiying.infrastructure.identity.security;

import cn.dev33.satoken.stp.StpInterface;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.RolePermissionRepository;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IUserDao;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Sa-Token role and permission provider. Roles come from the {@code identity_user.role}
 * column; fine-grained permission codes come from {@code sys_role_permission} via
 * {@link RolePermissionRepository}. The admin role resolves to {@code ["*"]} (seeded),
 * which Sa-Token treats as a wildcard granting every permission.
 */
@Component
public class StpInterfaceImpl implements StpInterface {

    private final IUserDao userMapper;
    private final RolePermissionRepository rolePermissions;

    public StpInterfaceImpl(IUserDao userMapper, RolePermissionRepository rolePermissions) {
        this.userMapper = userMapper;
        this.rolePermissions = rolePermissions;
    }

    @Override
    public List<String> getPermissionList(Object loginId, String loginType) {
        String role = userMapper.findRoleById(String.valueOf(loginId));
        if (role == null) {
            return List.of();
        }
        return rolePermissions.listPermissionCodesForRole(role);
    }

    @Override
    public List<String> getRoleList(Object loginId, String loginType) {
        String role = userMapper.findRoleById(String.valueOf(loginId));
        return role == null ? List.of("user") : List.of(role);
    }
}
