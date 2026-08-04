package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;

public interface UserCredentialRepository {
    UserCredentialEntity findByUserId(String userId);
    int insert(UserCredentialEntity credential);
}
