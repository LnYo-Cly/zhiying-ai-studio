package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IUserCredentialDao;
import org.springframework.stereotype.Repository;

@Repository
public class UserCredentialRepositoryAdapter implements UserCredentialRepository {
    private final IUserCredentialDao dao;
    public UserCredentialRepositoryAdapter(IUserCredentialDao dao) { this.dao = dao; }
    public UserCredentialEntity findByUserId(String userId) { return dao.findByUserId(userId); }
    public int insert(UserCredentialEntity entity) { return dao.insert(entity); }
}
