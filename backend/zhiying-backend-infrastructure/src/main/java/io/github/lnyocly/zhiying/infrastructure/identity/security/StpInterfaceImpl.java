package io.github.lnyocly.zhiying.infrastructure.identity.security;

import cn.dev33.satoken.stp.StpInterface;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IUserDao;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Sa-Token role provider: resolves the database {@code role} column for the current login id.
 * Admin routes use {@code StpUtil.checkRole("admin")} which calls through here.
 */
@Component
public class StpInterfaceImpl implements StpInterface {

    private final IUserDao userMapper;

    public StpInterfaceImpl(IUserDao userMapper) {
        this.userMapper = userMapper;
    }

    @Override
    public List<String> getPermissionList(Object loginId, String loginType) {
        return List.of();
    }

    @Override
    public List<String> getRoleList(Object loginId, String loginType) {
        String role = userMapper.findRoleById(String.valueOf(loginId));
        return role == null ? List.of("user") : List.of(role);
    }
}
