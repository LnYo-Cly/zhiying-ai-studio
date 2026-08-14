package io.github.lnyocly.zhiying.cases.operations;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.operations.dto.AuditLogPageResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.AuditLogResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.RequestIdProvider;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuditLogCaseImpl implements IAuditLogCase {

    private static final int DEFAULT_DAYS = 30;
    private static final int MAX_DAYS = 90;

    private final AuditLogRepository auditLogs;
    private final ObjectMapper objectMapper;
    private final MeterRegistry meters;
    private final RequestIdProvider requestIdProvider;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String actorUserId, String action, String target, String result) {
        record(actorUserId, action, target, result, Map.of());
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String actorUserId, String action, String target, String result, Map<String, ?> metadata) {
        meters.counter("zhiying.audit.events", "action", action, "result", result).increment();
        try {
            auditLogs.insert(new AuditLogEntity(
                    "aud_" + UUID.randomUUID(),
                    actorUserId,
                    action,
                    target,
                    result,
                    requestIdProvider.currentRequestId(),
                    objectMapper.writeValueAsString(metadata == null ? Map.of() : metadata),
                    Instant.now()
            ));
        } catch (Exception exception) {
            log.warn("audit log write failed action={} result={}", action, result);
        }
    }

    @Override
    public AuditLogPageResponseDTO list(String q, String actionPrefix, int page, int size, Integer days) {
        int limit = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 1);
        int offset = (safePage - 1) * limit;
        int windowDays = days == null ? DEFAULT_DAYS : Math.min(Math.max(days, 1), MAX_DAYS);
        Instant to = Instant.now();
        Instant from = to.minus(windowDays, ChronoUnit.DAYS);
        String query = q == null || q.isBlank() ? null : q.trim();
        String prefix = actionPrefix == null || actionPrefix.isBlank() ? null : actionPrefix.trim();
        List<AuditLogResponseDTO> items = auditLogs.list(query, prefix, from, to, limit, offset).stream()
                .map(this::toResponse)
                .toList();
        long total = auditLogs.count(query, prefix, from, to);
        return new AuditLogPageResponseDTO(items, total, safePage, limit);
    }

    private AuditLogResponseDTO toResponse(AuditLogEntity row) {
        return new AuditLogResponseDTO(
                row.getId(),
                row.getActorUserId(),
                row.getAction(),
                row.getTarget(),
                row.getResult(),
                row.getRequestId(),
                row.getMetadata(),
                row.getCreatedAt()
        );
    }
}
