package io.github.lnyocly.zhiying.infrastructure.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.IAuditLogDao;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class AuditLogRepositoryAdapter implements AuditLogRepository {
    private final IAuditLogDao dao;

    @Override
    public void insert(AuditLogEntity log) {
        dao.insert(log);
    }

    @Override
    public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) {
        return dao.list(q, actionPrefix, from, to, limit, offset);
    }

    @Override
    public long count(String q, String actionPrefix, Instant from, Instant to) {
        return dao.count(q, actionPrefix, from, to);
    }
}
