package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.model.entity.EmailVerificationEntity;
import java.time.Instant;

public interface EmailVerificationRepository {
    EmailVerificationEntity findValid(String tokenHash, Instant now);
    int insert(EmailVerificationEntity verification);
    int markUsed(String id, Instant usedAt);
}
