package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity;
import java.time.Instant;

public interface PasswordResetTokenRepository {
    PasswordResetTokenEntity findValid(String tokenHash, Instant now);
    int insert(PasswordResetTokenEntity token);
    int markUsed(String id, Instant usedAt);
    int revokeAllByUser(String userId, Instant usedAt);
}
