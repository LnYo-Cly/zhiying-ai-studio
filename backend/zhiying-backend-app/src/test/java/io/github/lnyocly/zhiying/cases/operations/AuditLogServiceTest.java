package io.github.lnyocly.zhiying.cases.operations;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.trigger.http.support.RequestIdFilter;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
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
        AuditLogCaseImpl service = new AuditLogCaseImpl(rows::add, new ObjectMapper(), meters, () -> "req_test_123");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE, "req_test_123");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        service.record("usr_1", "auth.login", "usr_1", "success");

        assertEquals("req_test_123", rows.get(0).getRequestId());
        assertEquals(1.0, meters.counter("zhiying.audit.events", "action", "auth.login", "result", "success").count());
        RequestContextHolder.resetRequestAttributes();
    }
}
