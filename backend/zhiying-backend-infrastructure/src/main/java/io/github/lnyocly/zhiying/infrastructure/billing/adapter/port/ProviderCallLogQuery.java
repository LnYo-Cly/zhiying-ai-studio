package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderCallLogDao;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/** Admin 查询供应商调用日志。 */
@Component
@RequiredArgsConstructor
public class ProviderCallLogQuery implements io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogQueryPort {

    private final IProviderCallLogDao dao;

    @Override
    public List<Map<String, Object>> list(String modelId, String providerInstanceId, String status,
                                           int limit, int offset) {
        return dao.list(blankToNull(modelId), blankToNull(providerInstanceId), blankToNull(status),
                Math.min(Math.max(limit, 1), 200), Math.max(offset, 0));
    }

    @Override
    public long count(String modelId, String providerInstanceId, String status) {
        return dao.count(blankToNull(modelId), blankToNull(providerInstanceId), blankToNull(status));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
