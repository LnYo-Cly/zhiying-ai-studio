package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.AuditLogPageResponseDTO;

import java.util.Map;

public interface IAuditLogCase {
    void record(String actorUserId, String action, String target, String result);

    void record(String actorUserId, String action, String target, String result, Map<String, ?> metadata);

    AuditLogPageResponseDTO list(String q, String actionPrefix, int page, int size, Integer days);
}
