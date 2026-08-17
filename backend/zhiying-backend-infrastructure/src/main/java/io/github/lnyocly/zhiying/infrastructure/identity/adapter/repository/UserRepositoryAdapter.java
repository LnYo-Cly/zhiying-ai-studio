package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IUserDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class UserRepositoryAdapter implements UserRepository {
    private final IUserDao dao;
    public UserRepositoryAdapter(IUserDao dao) { this.dao = dao; }
    public UserEntity findById(String id) { return dao.findById(id); }
    public UserEntity findByEmailNormalized(String emailNormalized) { return dao.findByEmailNormalized(emailNormalized); }
    public String findRoleById(String id) { return dao.findRoleById(id); }
    public List<String> listActiveIds() { return dao.listActiveIds(); }
    public List<UserEntity> findAll() { return dao.findAll(); }
    public int insert(UserEntity user) { return dao.insert(user); }
    public int updateStatus(String id, String status, Instant updatedAt) { return dao.updateStatus(id, status, updatedAt); }
    public int updateRole(String id, String role, Instant updatedAt) { return dao.updateRole(id, role, updatedAt); }
}
