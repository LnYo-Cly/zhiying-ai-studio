package io.github.lnyocly.zhiying.domain.billing.adapter.port;

import java.util.List;
import java.util.Map;

/** Admin 查询供应商调用日志。 */
public interface ProviderCallLogQueryPort {
    List<Map<String, Object>> list(String modelId, String providerInstanceId, String status, int limit, int offset);
    long count(String modelId, String providerInstanceId, String status);
}
