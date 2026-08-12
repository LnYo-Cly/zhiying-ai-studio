package io.github.lnyocly.zhiying.api.error;

import io.github.lnyocly.zhiying.trigger.http.support.RequestIdFilter;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class RequestIdFilterTest {

    private final RequestIdFilter filter = new RequestIdFilter();

    @Test
    void keepsSafeRequestIdHeader() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        request.addHeader(RequestIdFilter.REQUEST_ID_HEADER, "req-client-123");

        filter.doFilter(request, response, noopChain());

        assertEquals("req-client-123", response.getHeader(RequestIdFilter.REQUEST_ID_HEADER));
    }

    @Test
    void generatesRequestIdWhenHeaderIsMissing() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, noopChain());

        assertNotNull(response.getHeader(RequestIdFilter.REQUEST_ID_HEADER));
    }

    private FilterChain noopChain() {
        return (request, response) -> {
        };
    }
}
