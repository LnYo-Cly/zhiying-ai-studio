package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.PasswordResetTokenRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IPasswordResetTokenDao;
import org.springframework.stereotype.Component;

import java.time.Instant;

@Component
public class PasswordResetTokenRepositoryAdapter implements PasswordResetTokenRepository {
    private final IPasswordResetTokenDao dao;

    public PasswordResetTokenRepositoryAdapter(IPasswordResetTokenDao dao) {
        this.dao = dao;
    }

    @Override
    public PasswordResetTokenEntity findValid(String tokenHash, Instant now) { return dao.findValid(tokenHash, now); }

    @Override
    public int insert(PasswordResetTokenEntity token) { return dao.insert(token); }

    @Override
    public int markUsed(String id, Instant usedAt) { return dao.markUsed(id, usedAt); }

    @Override
    public int revokeAllByUser(String userId, Instant usedAt) { return dao.revokeAllByUser(userId, usedAt); }
}
