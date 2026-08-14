package io.github.lnyocly.zhiying.domain.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;

import java.time.Instant;
import java.util.List;

public interface AuditLogRepository {
    void insert(AuditLogEntity log);

    List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset);

    long count(String q, String actionPrefix, Instant from, Instant to);
}
