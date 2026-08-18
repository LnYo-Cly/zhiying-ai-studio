package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import java.time.Instant;
import java.util.List;

public interface UserRepository {
    UserEntity findById(String id);
    UserEntity findByEmailNormalized(String emailNormalized);
    String findRoleById(String id);
    List<String> listActiveIds();
    List<UserEntity> findAll();
    int insert(UserEntity user);
    int updateStatus(String id, String status, Instant updatedAt);
    int updateRole(String id, String role, Instant updatedAt);
}
