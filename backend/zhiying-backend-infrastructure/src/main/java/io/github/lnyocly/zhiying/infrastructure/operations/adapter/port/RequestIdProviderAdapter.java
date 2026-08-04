package io.github.lnyocly.zhiying.infrastructure.operations.adapter.port;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.RequestIdProvider;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.stereotype.Component;

@Component
public class RequestIdProviderAdapter implements RequestIdProvider {
    private static final String REQUEST_ID_ATTRIBUTE = "zhiying.requestId";

    @Override
    public String currentRequestId() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        Object value = attributes == null
                ? null
                : attributes.getAttribute(REQUEST_ID_ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
        return value == null ? "req_unknown" : value.toString();
    }
}
