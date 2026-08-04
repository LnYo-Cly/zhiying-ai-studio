package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.EmailVerificationRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.EmailVerificationEntity;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.IEmailVerificationDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;

@Repository
public class EmailVerificationRepositoryAdapter implements EmailVerificationRepository {
    private final IEmailVerificationDao dao;
    public EmailVerificationRepositoryAdapter(IEmailVerificationDao dao) { this.dao = dao; }
    public EmailVerificationEntity findValid(String tokenHash, Instant now) { return dao.findValid(tokenHash, now); }
    public int insert(EmailVerificationEntity entity) { return dao.insert(entity); }
    public int markUsed(String id, Instant usedAt) { return dao.markUsed(id, usedAt); }
}
