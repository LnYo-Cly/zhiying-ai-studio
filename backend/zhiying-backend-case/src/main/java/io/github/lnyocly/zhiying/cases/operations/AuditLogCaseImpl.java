package io.github.lnyocly.zhiying.cases.operations;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.RequestIdProvider;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditLogCaseImpl implements IAuditLogCase {

    private static final Logger log = LoggerFactory.getLogger(AuditLogCaseImpl.class);

    private final AuditLogRepository auditLogs;
    private final ObjectMapper objectMapper;
    private final MeterRegistry meters;
    private final RequestIdProvider requestIdProvider;

    public AuditLogCaseImpl(
            AuditLogRepository auditLogs,
            ObjectMapper objectMapper,
            MeterRegistry meters,
            RequestIdProvider requestIdProvider
    ) {
        this.auditLogs = auditLogs;
        this.objectMapper = objectMapper;
        this.meters = meters;
        this.requestIdProvider = requestIdProvider;
    }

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

}
