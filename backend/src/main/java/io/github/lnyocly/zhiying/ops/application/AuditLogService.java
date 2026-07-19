package io.github.lnyocly.zhiying.ops.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.RequestIdFilter;
import io.github.lnyocly.zhiying.ops.persistence.AuditLogEntity;
import io.github.lnyocly.zhiying.ops.persistence.AuditLogMapper;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditLogService {

    private static final Logger log = LoggerFactory.getLogger(AuditLogService.class);

    private final AuditLogMapper auditLogs;
    private final ObjectMapper objectMapper;
    private final MeterRegistry meters;

    public AuditLogService(AuditLogMapper auditLogs, ObjectMapper objectMapper, MeterRegistry meters) {
        this.auditLogs = auditLogs;
        this.objectMapper = objectMapper;
        this.meters = meters;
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
                    requestId(),
                    objectMapper.writeValueAsString(metadata == null ? Map.of() : metadata),
                    Instant.now()
            ));
        } catch (Exception exception) {
            log.warn("audit log write failed action={} result={}", action, result);
        }
    }

    private String requestId() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        Object value = attributes == null
                ? null
                : attributes.getAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
        return value == null ? "req_unknown" : value.toString();
    }
}
