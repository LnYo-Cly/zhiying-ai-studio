package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.RolePermissionRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.PermissionEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IRolePermissionDao;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Repository
public class RolePermissionRepositoryAdapter implements RolePermissionRepository {

    private final IRolePermissionDao dao;

    public RolePermissionRepositoryAdapter(IRolePermissionDao dao) {
        this.dao = dao;
    }

    @Override
    public List<String> listPermissionCodesForRole(String role) {
        return dao.findCodesByRole(role);
    }

    @Override
    public List<PermissionEntity> listAll() {
        return dao.findAll();
    }

    @Override
    @Transactional
    public void replaceRolePermissions(String role, List<String> permissionCodes) {
        dao.deleteByRole(role);
        if (permissionCodes == null) {
            return;
        }
        for (String code : permissionCodes) {
            dao.insert(role, code);
        }
    }
}
