package io.github.lnyocly.zhiying.domain.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;

public interface AuditLogRepository {
    void insert(AuditLogEntity log);
}
