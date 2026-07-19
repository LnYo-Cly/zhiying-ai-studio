package io.github.lnyocly.zhiying.ops.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.RequestIdFilter;
import io.github.lnyocly.zhiying.ops.persistence.AuditLogEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AuditLogServiceTest {

    @Test
    void writesAuditWithRequestIdAndMetrics() {
        List<AuditLogEntity> rows = new ArrayList<>();
        SimpleMeterRegistry meters = new SimpleMeterRegistry();
        AuditLogService service = new AuditLogService(log -> {
            rows.add(log);
            return 1;
        }, new ObjectMapper(), meters);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE, "req_test_123");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        service.record("usr_1", "auth.login", "usr_1", "success");

        assertEquals("req_test_123", rows.get(0).getRequestId());
        assertEquals(1.0, meters.counter("zhiying.audit.events", "action", "auth.login", "result", "success").count());
        RequestContextHolder.resetRequestAttributes();
    }
}
