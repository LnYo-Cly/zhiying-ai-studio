package io.github.lnyocly.zhiying.infrastructure.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.IAuditLogDao;
import org.springframework.stereotype.Repository;

@Repository
public class AuditLogRepositoryAdapter implements AuditLogRepository {
    private final IAuditLogDao dao;

    public AuditLogRepositoryAdapter(IAuditLogDao dao) {
        this.dao = dao;
    }

    @Override
    public void insert(AuditLogEntity log) {
        dao.insert(log);
    }
}
